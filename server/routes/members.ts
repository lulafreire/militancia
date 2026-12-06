import { parseEnv } from '../lib/env.js'
import { json, validationErrorResponse } from '../lib/http.js'
import { validateAccessToken } from '../lib/auth.js'
import type { RouteContext } from '../lib/types.js'
import type { Member, MemberRole } from '../../src/core/types/domain.js'
import { query } from '../lib/db.js'
import { applyMapPrecision } from '../lib/locationPrivacy.js'
import { buildPaginationMeta, parsePagination } from '../lib/pagination.js'

/** Tamanho de página padrão do diretório (o mesmo do front). */
const DIRECTORY_DEFAULT_PAGE_SIZE = 12

/** Teto do tamanho de página do diretório (o mesmo do front). */
const DIRECTORY_MAX_PAGE_SIZE = 100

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

/**
 * Mapeia uma linha `members` para `MemberProfile` (projeção pública,
 * sem e-mail, onboarding ou coordenadas exatas).
 */
function mapToProfile(row: MemberRow): {
  id: string
  name: string
  role: string
  city: string
  state: string
  mapPrecision: string
  engagementPoints: number
  avatarUrl: string | null
  bio: string | null
  joinedAt: string
  contact: string | null
} {
  return {
    id: row.id,
    name: row.name,
    role: row.role as MemberRole,
    city: row.city,
    state: row.state,
    mapPrecision: row.map_precision as Member['mapPrecision'],
    engagementPoints: row.engagement_points,
    avatarUrl: row.avatar_url ?? null,
    bio: row.bio ?? null,
    joinedAt: row.joined_at.toISOString(),
    contact: row.contact ?? null,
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
            onboarding_completed, contact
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

  return json(
    rows.map((row) => ({
      id: row.id,
      memberId: row.member_id,
      type: row.type as EngagementRow['type'],
      occurredAt: row.occurred_at.toISOString(),
      quantity: row.quantity,
      referenceId: row.reference_id ?? undefined,
    })),
    200,
  )
}

/** `GET /members/map` — lista de membros com mascaramento de privacidade aplicado. */
export async function getMapMembersHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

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
            onboarding_completed, contact
       FROM members
      WHERE ${conditions.join(' AND ')}
      ORDER BY name`,
    values,
  )

  return json(rows.map((row) => applyMapPrecision(toMember(row))), 200)
}

/** `GET /members/:memberId` — perfil público de um militante. */
export async function getMemberHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const targetId = context.params.memberId
  if (!targetId) {
    return json({ message: 'Identificador do membro não informado.', code: 'member_id_required' }, 400)
  }

  const rows = await query<MemberRow>(
    `SELECT id, name, email, role, city, state, avatar_url, lat, lng,
            map_precision, engagement_points, bio, joined_at,
            onboarding_completed, contact
       FROM members
      WHERE id = $1
        AND deleted_at IS NULL`,
    [targetId],
  )
  if (rows.length === 0) {
    return json({ message: 'Membro não encontrado.', code: 'member_not_found' }, 404)
  }

  return json(mapToProfile(rows[0]), 200)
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

  const { name, city, state, address_label, lat, lng, map_precision, bio } = body as Record<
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
           onboarding_completed = true,
           updated_at = $9
     WHERE id = $10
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
      now,
      memberId,
    ],
  )

  const rows = await query<MemberRow>(
    `SELECT id, name, email, role, city, state, avatar_url, lat, lng,
            map_precision, engagement_points, bio, joined_at,
            onboarding_completed, contact
       FROM members
      WHERE id = $1`,
    [memberId],
  )
  if (rows.length === 0) {
    return json({ message: 'Membro não encontrado.', code: 'member_not_found' }, 404)
  }

  return json(toMember(rows[0]), 200)
}

/** Converte uma linha `members` para o tipo `Member` completo. */
function toMember(row: MemberRow): Member {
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
  }
}
