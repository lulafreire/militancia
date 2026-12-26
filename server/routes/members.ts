import { parseEnv } from '../lib/env.js'
import { json, noContent, validationErrorResponse } from '../lib/http.js'
import { generateToken, hashPassword, validateAccessToken, verifyPassword } from '../lib/auth.js'
import { decodeDataUrl } from './media.js'
import type { RouteContext } from '../lib/types.js'
import type { Member, MemberRole, InterestArea } from '../../src/core/types/domain.js'
import { getPool, query, withTransaction } from '../lib/db.js'
import { applyMapPrecision } from '../lib/locationPrivacy.js'
import { buildPaginationMeta, parsePagination } from '../lib/pagination.js'
import { auditInputFrom, recordAudit } from '../lib/audit.js'
import { requireRoles } from '../lib/authorization.js'
import { validarInteresses } from '../lib/interestAreas.js'
import { hydratePosts } from './posts.js'
import type { PostRow } from './posts.js'
import { EVENT_LIST_COLUMNS, loadViewerEventState, toEvent } from './events.js'
import type { EventListRow } from './events.js'

/** Tamanho de página padrão do diretório (o mesmo do front). */
const DIRECTORY_DEFAULT_PAGE_SIZE = 12

/** Teto do tamanho de página do diretório (o mesmo do front). */
const DIRECTORY_MAX_PAGE_SIZE = 100

/** Teto do avatar em bytes (o mesmo do front: `MAX_IMAGE_BYTES` em `feed/utils/images`). */
const MAX_AVATAR_BYTES = 5 * 1024 * 1024

/** Membro do banco mapeado para o tipo de domínio. */
interface MemberRow {
  id: string
  name: string
  email: string
  role: string
  city: string
  state: string
  avatar_url: string | null
  lat: number | null
  lng: number | null
  map_precision: string
  engagement_points: number
  bio: string | null
  joined_at: Date
  onboarding_completed: boolean
  contact: string | null
  instagram_url: string | null
  facebook_url: string | null
  x_url: string | null
  linkedin_url: string | null
}

/** Linha de evento de engajamento do banco. */
interface EngagementRow {
  id: string
  member_id: string
  type: string
  occurred_at: Date
  quantity: number
  reference_id: string | null
}

/** Identifica o membro logado a partir do token de acesso. */
async function currentMemberId(context: RouteContext): Promise<string | null> {
  const authHeader = context.request.headers.get('authorization') ?? ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!bearer) return null
  return validateAccessToken(bearer)
}

/**
 * Resposta de erro padronizada quando o membro não está autenticado.
 */
function unauthorized(message: string, code: string): Response {
  return json({ message, code }, 401)
}

/** Resposta 404 padronizada quando o membro logado não existe mais. */
function memberNotFound(): Response {
  return json({ message: 'Membro não encontrado.', code: 'member_not_found' }, 404)
}

/**
 * Calcula o tamanho **decodificado** de um data URL base64.
 *
 * O `data` do contrato é a imagem em base64; o limite de 5 MB vale para o arquivo,
 * não para a string (que cresce ~4/3 com a codificação). O `padding` do base64 é
 * descontado para não superestimar o tamanho.
 */
function decodedBase64Bytes(dataUrl: string): number {
  const marker = dataUrl.indexOf(';base64,')
  const payload = dataUrl.slice(marker + ';base64,'.length)
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0
  return Math.floor((payload.length * 3) / 4) - padding
}

/**
 * Mapeia uma linha `members` para `MemberProfile` (projeção pública,
 * sem e-mail, onboarding ou coordenadas exatas).
 *
 * `avatarUrl`, `bio` e `contact` são **opcionais** no contrato: sem valor a chave
 * é omitida, nunca `null` — o `memberProfileSchema` do front
 * (`z.string().optional()`) rejeitaria `null`.
 */
function mapToProfile(
  row: MemberRow,
  interests?: string[],
  opcoes?: { incluirMapPrecision?: boolean },
): {
  id: string
  name: string
  role: string
  city: string
  state: string
  mapPrecision?: string
  engagementPoints: number
  avatarUrl?: string
  bio?: string
  joinedAt: string
  contact?: string
  socialLinks?: {
    instagram?: string
    facebook?: string
    x?: string
    linkedin?: string
  }
  interests?: string[]
} {
  // Hierarquia: `mapPrecision` só sai para admin/dirigente (visualização
  // militante reduzida — sem dados de localização de terceiros).
  return {
    id: row.id,
    name: row.name,
    role: row.role as MemberRole,
    city: row.city,
    state: row.state,
    ...(opcoes?.incluirMapPrecision === false
      ? {}
      : { mapPrecision: row.map_precision as Member['mapPrecision'] }),
    engagementPoints: row.engagement_points,
    avatarUrl: row.avatar_url ?? undefined,
    bio: row.bio ?? undefined,
    joinedAt: row.joined_at.toISOString(),
    contact: row.contact ?? undefined,
    socialLinks: serializeSocialLinks(row),
    ...(interests && interests.length > 0 ? { interests } : {}),
  }
}

/** `GET /members` — diretório paginado com busca, filtros e facetas de cidades. */
export async function listMembersHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const { page, pageSize, offset } = parsePagination(context.url.searchParams, {
    defaultPageSize: DIRECTORY_DEFAULT_PAGE_SIZE,
    maxPageSize: DIRECTORY_MAX_PAGE_SIZE,
  })

  const conditions: string[] = ['deleted_at IS NULL']
  const values: unknown[] = []
  let paramIndex = 1

  const city = context.url.searchParams.get('city')?.trim()
  if (city) {
    conditions.push(`city = $${paramIndex}`)
    values.push(city)
    paramIndex += 1
  }

  const role = context.url.searchParams.get('role')?.trim()
  if (role) {
    conditions.push(`role = $${paramIndex}`)
    values.push(role)
    paramIndex += 1
  }

  // Busca textual: nome, cidade ou bio. `ILIKE` com o `%` escapado garante que o
  // termo seja tratado como texto, e não como curinga do SQL.
  const search = context.url.searchParams.get('q')?.trim()
  if (search) {
    const pattern = `%${escapeLikePattern(search)}%`
    conditions.push(
      `(name ILIKE $${paramIndex} OR city ILIKE $${paramIndex} OR COALESCE(bio, '') ILIKE $${paramIndex})`,
    )
    values.push(pattern)
    paramIndex += 1
  }

  const where = conditions.join(' AND ')

  // O diretório lista **todos** os membros não excluídos, inclusive os que ainda
  // não informaram a localização (`lat`/`lng` NULL): a projeção resumida não tem
  // coordenadas, e esconder alguém do diretório só porque não fez o onboarding
  // seria uma surpresa. A coordenada é requisito do **mapa**, não do diretório.
  const countRows = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM members WHERE ${where}`,
    values,
  )
  const total = Number(countRows[0]?.count ?? 0)

  const rows = await query<MemberRow>(
    `SELECT id, name, email, role, city, state, avatar_url, lat, lng,
            map_precision, engagement_points, bio, joined_at,
            onboarding_completed, contact, instagram_url, facebook_url, x_url, linkedin_url
       FROM members
      WHERE ${where}
      ORDER BY name
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
    [...values, pageSize, offset],
  )

  // As facetas consideram **todos** os membros (não os filtrados): elas alimentam os
  // filtros da página, que precisam mostrar as opções disponíveis, e não só as da
  // seleção atual. É a mesma regra do mock (`buildCityFacets(mockDb.listMembers())`).
  const facetRows = await query<{ city: string; state: string; count: string }>(
    `SELECT city, state, COUNT(*)::text AS count
       FROM members
      WHERE deleted_at IS NULL
      GROUP BY city, state
      ORDER BY city, state`,
    [],
  )

  return json(
    {
      items: rows.map(toMemberSummary),
      pagination: buildPaginationMeta(page, pageSize, total),
      facets: {
        cities: facetRows.map((row) => ({
          city: row.city,
          state: row.state,
          count: Number(row.count),
        })),
      },
    },
    200,
  )
}

/**
 * Escapa os curingas do SQL (`%`, `_` e `\`) dentro de um termo de busca.
 *
 * Sem isso, o termo `%` traria a lista inteira — e um `_` casaria qualquer caractere.
 */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`)
}

/** Projeção pública resumida de um membro (`MemberSummary` do contrato). */
function toMemberSummary(row: MemberRow): {
  id: string
  name: string
  role: MemberRole
  city: string
  state: string
  avatarUrl?: string
  mapPrecision: Member['mapPrecision']
  engagementPoints: number
  bio?: string
} {
  return {
    id: row.id,
    name: row.name,
    role: row.role as MemberRole,
    city: row.city,
    state: row.state,
    ...(row.avatar_url ? { avatarUrl: row.avatar_url } : {}),
    mapPrecision: row.map_precision as Member['mapPrecision'],
    engagementPoints: row.engagement_points,
    ...(row.bio ? { bio: row.bio } : {}),
  }
}

/** `GET /members/me/engagement` — histórico de engajamento do membro logado. */
export async function getMyEngagementHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const rows = await query<EngagementRow>(
    `SELECT id, member_id, type, occurred_at, quantity, reference_id
       FROM engagement_events
      WHERE member_id = $1
      ORDER BY occurred_at DESC`,
    [memberId],
  )

  return json(rows.map(toEngagementEvent), 200)
}

/**
 * Mapeia uma linha de `engagement_events` para o contrato (`EngagementEvent`).
 *
 * Usada em `GET /members/me/engagement` e em `GET /members/me/export` (B7.4),
 * para que o histórico tenha o mesmo formato nos dois caminhos.
 */
function toEngagementEvent(row: EngagementRow): {
  id: string
  memberId: string
  type: string
  occurredAt: string
  quantity: number
  referenceId?: string
} {
  return {
    id: row.id,
    memberId: row.member_id,
    type: row.type,
    occurredAt: row.occurred_at.toISOString(),
    quantity: row.quantity,
    ...(row.reference_id ? { referenceId: row.reference_id } : {}),
  }
}

/** `GET /members/map` — lista de membros com mascaramento de privacidade aplicado.
 *
 * Hierarquia (decisão do titular): **apenas admin e dirigente** acessam a
 * localização no mapa — o militante não tem acesso às coordenadas de ninguém
 * (nem mascaradas), com `403` decidido no servidor.
 */
export async function getMapMembersHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireRoles(context, ['admin', 'dirigente'])
  if (!auth.ok) return auth.response

  const city = context.url.searchParams.get('city') ?? undefined
  const role = context.url.searchParams.get('role') ?? undefined

  const conditions: string[] = ['deleted_at IS NULL']
  const values: unknown[] = []
  let paramIndex = 1

  if (city) {
    conditions.push(`city = $${paramIndex}`)
    values.push(city)
    paramIndex += 1
  }
  if (role) {
    conditions.push(`role = $${paramIndex}`)
    values.push(role)
    paramIndex += 1
  }

  const rows = await query<MemberRow>(
    `SELECT id, name, email, role, city, state, avatar_url, lat, lng,
            map_precision, engagement_points, bio, joined_at,
            onboarding_completed, contact, instagram_url, facebook_url, x_url, linkedin_url
       FROM members
      WHERE ${conditions.join(' AND ')}
      ORDER BY name`,
    values,
  )

  return json(rows.map((row) => applyMapPrecision(toMember(row))), 200)
}

/** `GET /members/:memberId` — perfil público de um militante.
 *
 * Hierarquia (decisão do titular): o **militante** vê o perfil reduzido — o
 * servidor omite `mapPrecision` (dados de localização de terceiros); **admin e
 * dirigente** recebem o perfil completo.
 */
export async function getMemberHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  // Todos os papéis acessam (a visão do militante é reduzida abaixo); o ator
  // vem com o papel conferido no banco para decidir o que sai na resposta.
  const auth = await requireRoles(context, ['militante', 'dirigente', 'admin'])
  if (!auth.ok) return auth.response
  const gestor = auth.actor.role !== 'militante'

  const targetId = context.params.memberId
  if (!targetId) {
    return json({ message: 'Identificador do membro não informado.', code: 'member_id_required' }, 400)
  }

  const rows = await query<MemberRow>(
    `SELECT id, name, email, role, city, state, avatar_url, lat, lng,
            map_precision, engagement_points, bio, joined_at,
            onboarding_completed, contact, instagram_url, facebook_url, x_url, linkedin_url
       FROM members
      WHERE id = $1
        AND deleted_at IS NULL`,
    [targetId],
  )
  if (rows.length === 0) {
    return json({ message: 'Membro não encontrado.', code: 'member_not_found' }, 404)
  }

  const mapaInteresses = await carregarInterests([targetId])
  return json(
    mapToProfile(rows[0], mapaInteresses.get(targetId), { incluirMapPrecision: gestor }),
    200,
  )
}

/** `PUT /members/me` — atualiza o perfil/onboarding do membro logado. */
export async function updateMyProfileHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const body = context.body
  if (!body || typeof body !== 'object') {
    return validationErrorResponse('Corpo da requisição inválido.')
  }

  const { name, city, state, address_label, lat, lng, map_precision, bio, socialLinks, interests: interessesBody } = body as Record<
    string,
    unknown
  >

  if (typeof name !== 'string' || name.trim().length < 3) {
    return validationErrorResponse('O nome deve ter pelo menos 3 caracteres.')
  }
  if (typeof city !== 'string' || city.trim().length === 0) {
    return validationErrorResponse('A cidade é obrigatória.')
  }
  if (typeof state !== 'string' || !/^[A-Z]{2}$/.test(state)) {
    return validationErrorResponse('O estado deve ter 2 letras maiúsculas (ex.: SP).')
  }
  if (typeof bio !== 'undefined' && bio !== null && (typeof bio !== 'string' || bio.length > 280)) {
    return validationErrorResponse('A bio deve ter no máximo 280 caracteres.')
  }
  if (
    typeof map_precision !== 'undefined' &&
    map_precision !== null &&
    !['exact', 'approx', 'district'].includes(map_precision as string)
  ) {
    return validationErrorResponse(
      "A precisão do mapa deve ser 'exact', 'approx' ou 'district'.",
    )
  }
  if (typeof lat !== 'undefined' && lat !== null && (typeof lat !== 'number' || lat < -90 || lat > 90)) {
    return validationErrorResponse('A latitude deve estar entre -90 e 90.')
  }
  if (typeof lng !== 'undefined' && lng !== null && (typeof lng !== 'number' || lng < -180 || lng > 180)) {
    return validationErrorResponse('A longitude deve estar entre -180 e 180.')
  }
  if ((lat === null) !== (lng === null)) {
    return validationErrorResponse('Latitude e longitude devem ser informadas juntas.')
  }

  // F1 — redes sociais: valida as URLs informadas (https + domínio da rede).
  const redes = (socialLinks ?? {}) as Record<string, unknown>
  const urls: Record<string, string | null> = {}
  for (const rede of ['instagram', 'facebook', 'x', 'linkedin']) {
    const valor = redes[rede]
    if (valor === undefined || valor === null || valor === '') {
      urls[rede] = null
      continue
    }
    if (typeof valor !== 'string') {
      return validationErrorResponse(`A URL de \`${rede}\` deve ser um texto.`)
    }
    const erro = validarUrlSocial(rede, valor.trim())
    if (erro) return validationErrorResponse(erro)
    urls[rede] = valor.trim()
  }

  // F2 — áreas de interesse: `undefined` = sem alteração; array = substitui tudo.
  const validacaoInteresses = validarInteresses(interessesBody)
  if (!validacaoInteresses.ok) {
    return validationErrorResponse(validacaoInteresses.message)
  }
  const trocarInteresses = interessesBody !== undefined

  const now = new Date().toISOString()
  await query(
    `UPDATE members
       SET name = $1,
           city = $2,
           state = $3,
           address_label = $4,
           lat = $5,
           lng = $6,
           map_precision = $7,
           bio = $8,
           instagram_url = $9,
           facebook_url = $10,
           x_url = $11,
           linkedin_url = $12,
           onboarding_completed = true,
           updated_at = $13
     WHERE id = $14
       AND deleted_at IS NULL`,
    [
      name.trim(),
      city.trim(),
      state,
      address_label ?? null,
      lat ?? null,
      lng ?? null,
      map_precision ?? 'district',
      bio ?? null,
      urls.instagram,
      urls.facebook,
      urls.x,
      urls.linkedin,
      now,
      memberId,
    ],
  )

  // F2 — troca total dos interesses (DELETE+INSERT atômicos) quando o campo veio.
  if (trocarInteresses) {
    const pool = getPool()
    if (!pool) {
      return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
    }
    await withTransaction(pool, async (client) => {
      await client.query(`DELETE FROM member_interests WHERE member_id = $1`, [memberId])
      for (const area of validacaoInteresses.interests) {
        await client.query(
          `INSERT INTO member_interests (member_id, area_slug) VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [memberId, area],
        )
      }
    })
  }

  const rows = await query<MemberRow>(
    `SELECT id, name, email, role, city, state, avatar_url, lat, lng,
            map_precision, engagement_points, bio, joined_at,
            onboarding_completed, contact, instagram_url, facebook_url, x_url, linkedin_url
       FROM members
      WHERE id = $1`,
    [memberId],
  )
  if (rows.length === 0) {
    return json({ message: 'Membro não encontrado.', code: 'member_not_found' }, 404)
  }

  const mapaInteresses = await carregarInterests([memberId])
  return json(toMember(rows[0], mapaInteresses.get(memberId)), 200)
}

/**
 * F2 — carrega os interesses de uma lista de militantes em UMA consulta
 * (evita N+1 nos endpoints que projetam vários membros). Retorna um mapa
 * `member_id -> slugs`; membros sem interesses não aparecem no mapa.
 */
export async function carregarInterests(memberIds: string[]): Promise<Map<string, InterestArea[]>> {
  const mapa = new Map<string, InterestArea[]>()
  if (memberIds.length === 0) return mapa
  // `?? []`: mocks antigos (testes que não enfileiram a consulta de interesses)
  // devolvem undefined; em produção o pg sempre devolve um array.
  const rows = (await query<{ member_id: string; area_slug: string }>(
    `SELECT member_id, area_slug
       FROM member_interests
      WHERE member_id = ANY($1)
      ORDER BY area_slug`,
    [memberIds],
  )) ?? []
  for (const row of rows) {
    const atual = mapa.get(row.member_id) ?? []
    atual.push(row.area_slug as InterestArea)
    mapa.set(row.member_id, atual)
  }
  return mapa
}

/** Converte uma linha `members` para o tipo `Member` completo. */
function toMember(row: MemberRow, interests?: InterestArea[]): Member {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role as MemberRole,
    city: row.city,
    state: row.state,
    avatarUrl: row.avatar_url ?? undefined,
    lat: row.lat ?? 0,
    lng: row.lng ?? 0,
    mapPrecision: row.map_precision as Member['mapPrecision'],
    engagementPoints: row.engagement_points,
    bio: row.bio ?? undefined,
    joinedAt: row.joined_at.toISOString(),
    onboardingCompleted: row.onboarding_completed,
    ...(interests && interests.length > 0 ? { interests } : {}),
  }
}

/** E5/F1 — resumo das URLs sociais do militante (só as informadas). */
function serializeSocialLinks(row: MemberRow): {
  instagram?: string
  facebook?: string
  x?: string
  linkedin?: string
} {
  return {
    ...(row.instagram_url ? { instagram: row.instagram_url } : {}),
    ...(row.facebook_url ? { facebook: row.facebook_url } : {}),
    ...(row.x_url ? { x: row.x_url } : {}),
    ...(row.linkedin_url ? { linkedin: row.linkedin_url } : {}),
  }
}

/** Domínios permitidos por rede (evita URLs arbitrárias no perfil público). */
const SOCIAL_HOSTS: Record<string, RegExp> = {
  instagram: /(^|\.)instagram\.com$/i,
  facebook: /(^|\.)facebook\.com$/i,
  x: /(^|\.)(x|twitter)\.com$/i,
  linkedin: /(^|\.)linkedin\.com$/i,
}

/** Valida a URL social (https + domínio da rede). Retorna mensagem de erro ou null. */
function validarUrlSocial(rede: string, url: string): string | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return 'Informe a URL completa (começando com https://).'
  }
  if (parsed.protocol !== 'https:') {
    return 'A URL deve começar com https://.'
  }
  const host = parsed.hostname.toLowerCase()
  if (!SOCIAL_HOSTS[rede]?.test(host)) {
    return `A URL não pertence à rede \`${rede}\`.`
  }
  return null
}

/** Projeção completa gravada/retornada pelas operações de avatar (mesmas colunas de `toMember`). */
const MEMBER_RETURNING_COLUMNS = `id, name, email, role, city, state, avatar_url, lat, lng,
       map_precision, engagement_points, bio, joined_at, onboarding_completed, contact`

/**
 * `POST /members/me/avatar` — envia (ou troca) a foto de perfil (sprints B7.4 e C1).
 *
 * O contrato envia a imagem como **data URL base64** (`AvatarUploadInput`); desde a
 * C1 o servidor decodifica, grava os bytes na tabela `media` e guarda em
 * `members.avatar_url` a **URL pública** do arquivo (`GET /media/:id`) — as
 * respostas de perfil deixam de carregar o base64 inteiro. O avatar anterior que
 * veio do storage é removido da `media` (data URLs antigas não têm linha).
 *
 * O limite de 5 MB espelha a validação do front (`MAX_IMAGE_BYTES`); acima disso o
 * contrato prevê `413`.
 */
export async function uploadMyAvatarHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const body = context.body
  if (!body || typeof body !== 'object') {
    return validationErrorResponse('Corpo da requisição inválido.')
  }

  const { fileName, contentType, data } = body as Record<string, unknown>
  if (typeof fileName !== 'string' || fileName.trim().length === 0) {
    return validationErrorResponse('Informe o nome do arquivo.')
  }
  if (typeof contentType !== 'string' || !contentType.startsWith('image/')) {
    return validationErrorResponse('O contentType deve ser uma imagem (image/*).')
  }
  if (typeof data !== 'string' || !data.startsWith('data:') || !data.includes(';base64,')) {
    return validationErrorResponse('O avatar deve ser um data URL base64 (data:image/...;base64,...).')
  }
  if (decodedBase64Bytes(data) > MAX_AVATAR_BYTES) {
    return json({ message: 'A imagem não pode passar de 5 MB.', code: 'payload_too_large' }, 413)
  }
  const bytes = decodeDataUrl(data)
  if (!bytes) {
    return validationErrorResponse('O conteúdo da imagem não é um base64 válido.')
  }

  const pool = getPool()
  if (!pool) {
    return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
  }

  const now = new Date().toISOString()
  const mediaId = generateToken()
  const url = `${context.url.origin}/api/media/${mediaId}`

  const resultado = await withTransaction(pool, async (client) => {
    // Remove a mídia do avatar anterior (quando ela aponta para o storage da C1).
    const atual = await client.query<{ avatar_url: string | null }>(
      `SELECT avatar_url FROM members WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
      [memberId],
    )
    const anterior = /\/api\/media\/([0-9a-f]{64})$/.exec(atual.rows[0]?.avatar_url ?? '')
    if (anterior) {
      await client.query(`DELETE FROM media WHERE id = $1 AND member_id = $2`, [
        anterior[1],
        memberId,
      ])
    }

    await client.query(
      `INSERT INTO media (id, member_id, file_name, content_type, url, size_bytes, data)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [mediaId, memberId, fileName.trim(), contentType, url, bytes.length, bytes],
    )

    return client.query<MemberRow>(
      `UPDATE members
          SET avatar_url = $1,
              updated_at = $2
        WHERE id = $3
          AND deleted_at IS NULL
        RETURNING ${MEMBER_RETURNING_COLUMNS}`,
      [url, now, memberId],
    )
  })
  if (resultado.rows.length === 0) return memberNotFound()

  return json(toMember(resultado.rows[0]), 200)
}

/** `DELETE /members/me/avatar` — remove a foto de perfil (sprint B7.4). */
export async function deleteMyAvatarHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const now = new Date().toISOString()
  const rows = await query<MemberRow>(
    `UPDATE members
        SET avatar_url = NULL,
            updated_at = $1
      WHERE id = $2
        AND deleted_at IS NULL
      RETURNING ${MEMBER_RETURNING_COLUMNS}`,
    [now, memberId],
  )
  if (rows.length === 0) return memberNotFound()

  return json(toMember(rows[0]), 200)
}

/** Linha mínima usada na troca de senha (não devolve o hash para fora). */
interface PasswordRow {
  id: string
  name: string
  password_hash: string | null
}

/**
 * `POST /members/me/password` — troca a senha do titular (sprint B7.4).
 *
 * A senha atual é conferida com o mesmo `verifyPassword` do login; sem senha
 * definida na conta (contas do seed sem `SEED_PASSWORD`) a troca também é `401`,
 * porque não há o que conferir. A troca fica na trilha de auditoria, na mesma
 * transação da gravação.
 */
export async function changeMyPasswordHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const body = context.body
  if (!body || typeof body !== 'object') {
    return validationErrorResponse('Corpo da requisição inválido.')
  }

  const { currentPassword, password } = body as Record<string, unknown>
  if (typeof currentPassword !== 'string' || currentPassword.length < 1) {
    return validationErrorResponse('Informe a senha atual.')
  }
  if (typeof password !== 'string' || password.length < 8) {
    return validationErrorResponse('A senha precisa de ao menos 8 caracteres.')
  }

  const pool = getPool()
  if (!pool) {
    return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
  }

  const rows = await query<PasswordRow>(
    `SELECT id, name, password_hash
       FROM members
      WHERE id = $1
        AND deleted_at IS NULL`,
    [memberId],
  )
  const member = rows[0]
  if (!member) return memberNotFound()

  const currentOk = member.password_hash
    ? await verifyPassword(currentPassword, member.password_hash)
    : false
  if (!currentOk) {
    return json({ message: 'Senha atual incorreta.', code: 'invalid_current_password' }, 401)
  }

  const passwordHash = await hashPassword(password)
  const now = new Date().toISOString()

  await withTransaction(pool, async (client) => {
    await client.query(
      `UPDATE members
          SET password_hash = $1,
              updated_at = $2
        WHERE id = $3
          AND deleted_at IS NULL`,
      [passwordHash, now, memberId],
    )

    await recordAudit(
      auditInputFrom(context, { id: member.id, name: member.name }, {
        action: 'member.password.change',
        targetType: 'member',
        targetId: memberId,
      }),
      client,
    )
  })

  return noContent()
}

/** Linha de RSVP usada na exportação (formato completo do contrato `Rsvp`). */
interface RsvpExportRow {
  id: string
  event_id: string
  member_id: string
  status: string
  created_at: Date
  updated_at: Date
  cancelled_at: Date | null
  checked_in_at: Date | null
}

/**
 * `GET /members/me/export` — exporta os dados do titular (portabilidade LGPD,
 * sprint B7.4).
 *
 * O pacote segue o `PersonalDataExport` do contrato: perfil completo, publicações
 * (no formato do feed), eventos **organizados** pelo titular, inscrições e
 * histórico de engajamento — as mesmas fontes que o mock exporta.
 */
export async function exportMyDataHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const memberRows = await query<MemberRow>(
    `SELECT ${MEMBER_RETURNING_COLUMNS}
       FROM members
      WHERE id = $1
        AND deleted_at IS NULL`,
    [memberId],
  )
  const member = memberRows[0]
  if (!member) return memberNotFound()

  const postRows = await query<PostRow>(
    `SELECT id, author_id_snapshot, content, status, likes_count, reports_count,
            edited_at, created_at, updated_at
       FROM posts
      WHERE author_id = $1
      ORDER BY created_at DESC, id`,
    [memberId],
  )
  const posts = await hydratePosts(postRows, memberId)

  const eventRows = await query<EventListRow>(
    `SELECT ${EVENT_LIST_COLUMNS}
       FROM events
      WHERE organizer_id = $1
      ORDER BY starts_at ASC, id`,
    [memberId],
  )
  const { rsvpCounts, waitlistCounts, viewerRsvps } = await loadViewerEventState(
    eventRows.map((row) => row.id),
    memberId,
  )
  const events = eventRows.map((row) =>
    toEvent(
      row,
      rsvpCounts.get(row.id) ?? 0,
      viewerRsvps.get(row.id),
      waitlistCounts.get(row.id) ?? 0,
    ),
  )

  const rsvpRows = await query<RsvpExportRow>(
    `SELECT id, event_id, member_id, status, created_at, updated_at, cancelled_at, checked_in_at
       FROM rsvps
      WHERE member_id = $1
      ORDER BY created_at ASC, id`,
    [memberId],
  )
  const rsvps = rsvpRows.map((row) => ({
    id: row.id,
    eventId: row.event_id,
    memberId: row.member_id,
    status: row.status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    ...(row.cancelled_at ? { cancelledAt: row.cancelled_at.toISOString() } : {}),
    ...(row.checked_in_at ? { checkedInAt: row.checked_in_at.toISOString() } : {}),
  }))

  const engagementRows = await query<EngagementRow>(
    `SELECT id, member_id, type, occurred_at, quantity, reference_id
       FROM engagement_events
      WHERE member_id = $1
      ORDER BY occurred_at DESC`,
    [memberId],
  )

  return json(
    {
      generatedAt: new Date().toISOString(),
      member: toMember(member),
      posts,
      events,
      rsvps,
      engagement: engagementRows.map(toEngagementEvent),
    },
    200,
  )
}

/** Linha de preferência de notificação. */
interface NotificationPreferenceRow {
  push_enabled: boolean
  updated_at: Date
}

/** `GET /members/me/notification-preferences` — lê as preferências (sprint B7.4). */
export async function getNotificationPreferencesHandler(
  context: RouteContext,
): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const rows = await query<NotificationPreferenceRow>(
    `SELECT push_enabled, updated_at
       FROM notification_preferences
      WHERE member_id = $1`,
    [memberId],
  )

  const stored = rows[0]
  if (stored) {
    return json({ pushEnabled: stored.push_enabled, updatedAt: stored.updated_at.toISOString() }, 200)
  }

  // Sem linha gravada, o push é opt-in desligado — o mesmo default do mock.
  return json({ pushEnabled: false, updatedAt: new Date().toISOString() }, 200)
}

/**
 * `PUT /members/me/notification-preferences` — grava as preferências (sprint B7.4).
 *
 * O *upsert* em uma instrução só evita corrida entre criar e atualizar; o
 * `RETURNING` devolve a linha como ficou (o trigger de `updated_at` roda antes).
 */
export async function updateNotificationPreferencesHandler(
  context: RouteContext,
): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const body = context.body
  if (!body || typeof body !== 'object') {
    return validationErrorResponse('Corpo da requisição inválido.')
  }

  const { pushEnabled } = body as Record<string, unknown>
  if (typeof pushEnabled !== 'boolean') {
    return validationErrorResponse('O campo pushEnabled deve ser booleano.')
  }

  const now = new Date().toISOString()
  const rows = await query<NotificationPreferenceRow>(
    `INSERT INTO notification_preferences (member_id, push_enabled, updated_at)
          VALUES ($1, $2, $3)
     ON CONFLICT (member_id) DO UPDATE
            SET push_enabled = EXCLUDED.push_enabled
       RETURNING push_enabled, updated_at`,
    [memberId, pushEnabled, now],
  )

  const stored = rows[0]
  return json(
    stored
      ? { pushEnabled: stored.push_enabled, updatedAt: stored.updated_at.toISOString() }
      : { pushEnabled, updatedAt: now },
    200,
  )
}

/**
 * `DELETE /members/me` — exclui a conta do titular (LGPD, sprint B7.4).
 *
 * O contrato pede **anonimização** do conteúdo publicado e revogação de sessões e
 * assinaturas push — tudo na mesma transação:
 *
 * - `members` vira sentinela (`deleted+<id>@anon.invalid`, o previsto no schema),
 *   sem senha, avatar, bio, contato, coordenadas e pontos; some do diretório.
 * - Publicações saem do feed (`status = 'removed'`) e perdem o autor
 *   (`author_id = NULL`; o snapshot preserva o id no contrato).
 * - Comentários, denúncias, eventos organizados e trilha de auditoria apontam para
 *   `NULL` no autor (o snapshot de auditoria preserva o id e o nome originais).
 * - Sessões de refresh são revogadas, assinaturas push e preferências apagadas, e
 *   tokens de reset/verificação removidos — a conta não pode mais entrar.
 *
 * O access token é stateless e expira sozinho em 15 min; sem refresh, a sessão não
 * se renova. Linhas de `media` (C1) também são removidas quando essa tabela passar
 * a ser gravada.
 */
export async function deleteMyAccountHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const pool = getPool()
  if (!pool) {
    return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
  }

  const rows = await query<{ id: string; name: string; email: string }>(
    `SELECT id, name, email
       FROM members
      WHERE id = $1
        AND deleted_at IS NULL`,
    [memberId],
  )
  const member = rows[0]
  if (!member) return memberNotFound()

  const anonymizedEmail = `deleted+${memberId}@anon.invalid`
  const now = new Date().toISOString()

  await withTransaction(pool, async (client) => {
    // Tentativas de login ficam ligadas ao e-mail original: saem junto.
    await client.query(`DELETE FROM login_attempts WHERE email = $1`, [member.email])

    // Sessões e dispositivos: nada da conta continua autenticado ou notificável.
    await client.query(
      `UPDATE refresh_sessions
          SET revoked_at = $1
        WHERE member_id = $2
          AND revoked_at IS NULL`,
      [now, memberId],
    )
    await client.query(`DELETE FROM push_subscriptions WHERE member_id = $1`, [memberId])
    await client.query(`DELETE FROM notification_preferences WHERE member_id = $1`, [memberId])
    await client.query(`DELETE FROM password_reset_tokens WHERE member_id = $1`, [memberId])
    await client.query(`DELETE FROM email_verification_tokens WHERE member_id = $1`, [memberId])
    await client.query(`DELETE FROM media WHERE member_id = $1`, [memberId])

    // Conteúdo publicado é anonimizado, não apagado (moderação preserva o histórico).
    await client.query(
      `UPDATE posts
          SET author_id = NULL,
              status = 'removed'
        WHERE author_id = $1`,
      [memberId],
    )
    await client.query(`UPDATE post_comments SET author_id = NULL WHERE author_id = $1`, [
      memberId,
    ])
    await client.query(`UPDATE content_reports SET reporter_id = NULL WHERE reporter_id = $1`, [
      memberId,
    ])
    await client.query(`UPDATE events SET organizer_id = NULL WHERE organizer_id = $1`, [memberId])
    await client.query(`UPDATE audit_log SET actor_id = NULL WHERE actor_id = $1`, [memberId])

    // O histórico de engajamento é pessoal: sai junto com o titular; o total
    // materializado volta a 0 para não sobrar soma sem fonte.
    await client.query(`DELETE FROM engagement_events WHERE member_id = $1`, [memberId])

    await client.query(
      `UPDATE members
          SET name = 'Conta excluída',
              email = $1,
              avatar_url = NULL,
              bio = NULL,
              contact = NULL,
              address_label = NULL,
              lat = NULL,
              lng = NULL,
              password_hash = NULL,
              engagement_points = 0,
              deleted_at = $2,
              updated_at = $2
        WHERE id = $3
          AND deleted_at IS NULL`,
      [anonymizedEmail, now, memberId],
    )

    // O snapshot do audit_log (id e nome) sobrevive à anonimização do autor.
    await recordAudit(
      auditInputFrom(context, { id: member.id, name: member.name }, {
        action: 'member.delete',
        targetType: 'member',
        targetId: memberId,
      }),
      client,
    )
  })

  return noContent()
}
