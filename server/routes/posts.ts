import { parseEnv } from '../lib/env.js'
import { json, noContent, validationErrorResponse } from '../lib/http.js'
import { generateToken, validateAccessToken } from '../lib/auth.js'
import type { RouteContext } from '../lib/types.js'
import { getPool, query, withTransaction } from '../lib/db.js'
import { buildPaginationMeta, parsePagination } from '../lib/pagination.js'
import { recordEngagementEvent } from '../lib/engagement.js'
import { notify } from '../lib/notifications.js'
import { sendPushToMember } from '../lib/push.js'

/** Tamanho de página padrão do feed (o mesmo do front). */
const FEED_DEFAULT_PAGE_SIZE = 8

/** Teto do tamanho de página do feed (o mesmo do front). */
const FEED_MAX_PAGE_SIZE = 50

/** Linha de publicação do banco. */
export interface PostRow {
  id: string
  author_id_snapshot: string
  content: string
  status: string
  likes_count: number
  reports_count: number
  edited_at: Date | null
  created_at: Date
  updated_at: Date
}

/** Foto da publicação. */
interface PostImageRow {
  post_id: string
  url: string
}

/** Comentário da publicação. */
interface PostCommentRow {
  id: string
  post_id: string
  author_id_snapshot: string
  content: string
  created_at: Date
}

/** Motivos de denúncia aceitos pelo contrato (`ReportReason`). */
const REPORT_REASONS = ['spam', 'violence', 'misinformation', 'privacy', 'other'] as const

/** Máximo de fotos por publicação (limite do contrato). */
const MAX_POST_IMAGES = 4

/** Máximo de caracteres do texto da publicação (limite do contrato). */
const MAX_POST_CONTENT = 1000

/** Máximo de caracteres de um comentário (limite do contrato). */
const MAX_COMMENT_CONTENT = 500

/** Comentário serializado no formato do contrato (`PostComment`). */
interface PostComment {
  id: string
  authorId: string
  content: string
  createdAt: string
}

/** Publicação serializada no formato do contrato (`Post`). */
interface HydratedPost {
  id: string
  authorId: string
  content: string
  imageUrls?: string[]
  likes: number
  likedByMe: boolean
  comments: PostComment[]
  createdAt: string
  updatedAt: string
  editedAt?: string
  status: string
  reportsCount: number
}

/** Identifica o membro logado a partir do token de acesso. */
async function currentMemberId(context: RouteContext): Promise<string | null> {
  const authHeader = context.request.headers.get('authorization') ?? ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!bearer) return null
  return validateAccessToken(bearer)
}

/** Erro 401 padronizado. */
function unauthorized(message: string, code: string): Response {
  return json({ message, code }, 401)
}

/** Erro 403 padronizado (papel ou autoria insuficiente). */
function forbidden(message: string, code: string): Response {
  return json({ message, code }, 403)
}

/** Erro 404 padronizado. */
function notFound(message: string, code: string): Response {
  return json({ message, code }, 404)
}

/** Erro 503 padronizado (banco não configurado). */
function databaseUnavailable(): Response {
  return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
}

/**
 * Normaliza a lista de fotos da publicação.
 *
 * Devolve `null` quando o valor não é uma lista válida (o chamador responde `400`).
 * A lista vazia é válida: o contrato permite uma publicação só com texto, e
 * `imageUrls: []` significa "sem fotos".
 */
function normalizeImageUrls(value: unknown): string[] | null {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) return null
  if (value.length > MAX_POST_IMAGES) return null
  const urls: string[] = []
  for (const item of value) {
    if (typeof item !== 'string' || item.trim().length === 0) return null
    urls.push(item.trim())
  }
  return urls
}

/** Lê o número de linhas afetadas por uma instrução (compatível com `pg` e com mocks). */
function affectedRows(result: unknown): number {
  const rowCount = (result as { rowCount?: number } | undefined)?.rowCount
  if (typeof rowCount === 'number') return rowCount
  const rows = (result as { rows?: unknown[] } | undefined)?.rows
  return Array.isArray(rows) ? rows.length : 0
}

/**
 * `GET /posts` — feed paginado de publicações.
 *
 * Só entram as publicações **publicadas**: as removidas (por exclusão do autor ou
 * moderação) continuam no banco para a auditoria, mas somem do feed — o mesmo
 * comportamento do mock.
 *
 * As curtidas, os comentários e as fotos são carregados em lote (uma consulta por
 * tipo, filtrando pelos ids da página), e não por publicação: `N+1` em um feed de 8
 * itens viraria 25 consultas.
 */
export async function listPostsHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const { page, pageSize, offset } = parsePagination(context.url.searchParams, {
    defaultPageSize: FEED_DEFAULT_PAGE_SIZE,
    maxPageSize: FEED_MAX_PAGE_SIZE,
  })

  // Busca opcional por palavra-chave (`q`): filtra pelo conteúdo da publicação.
  const termo = (context.url.searchParams.get('q') ?? '').trim()
  if (termo.length > 100) {
    return validationErrorResponse('A busca (`q`) deve ter no máximo 100 caracteres.')
  }

  // Escapa os curingas do LIKE para que `%`/`_` digitados sejam literais
  // (o escape padrão do LIKE/ILIKE no Postgres é a barra invertida).
  const padrao = termo === '' ? null : `%${termo.replace(/[\\%_]/g, (curinga) => `\\${curinga}`)}%`

  // A numeração dos placeholders é posicional no Postgres: com busca, o padrão
  // ILIKE entra como $1 (no WHERE, antes do LIMIT/OFFSET).
  const filtroBusca = padrao === null ? '' : ' AND content ILIKE $1'
  const parametrosConsulta = padrao === null ? [pageSize, offset] : [padrao, pageSize, offset]
  const limiteOffset = padrao === null ? 'LIMIT $1 OFFSET $2' : 'LIMIT $2 OFFSET $3'

  const countRows = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM posts WHERE status = 'published'${filtroBusca}`,
    padrao === null ? [] : [padrao],
  )
  const total = Number(countRows[0]?.count ?? 0)

  const rows = await query<PostRow>(
    `SELECT id, author_id_snapshot, content, status, likes_count, reports_count,
            edited_at, created_at, updated_at
       FROM posts
      WHERE status = 'published'${filtroBusca}
      ORDER BY created_at DESC, id
      ${limiteOffset}`,
    parametrosConsulta,
  )

  const items = await hydratePosts(rows, memberId)

  return json(
    {
      items,
      pagination: buildPaginationMeta(page, pageSize, total),
    },
    200,
  )
}

/**
 * Carrega fotos, comentários e curtidas de uma página de publicações.
 *
 * Cada tipo vem em uma única consulta (`= ANY($1)`), e o resultado é indexado por
 * publicação para remontar a lista na ordem original.
 *
 * Exportada porque `GET /members/me/export` (sprint B7.4) devolve as publicações
 * do titular no mesmo formato do contrato (`Post`).
 */
export async function hydratePosts(
  rows: PostRow[],
  viewerId: string,
): Promise<HydratedPost[]> {
  if (rows.length === 0) return []
  const ids = rows.map((row) => row.id)

  const images = await query<PostImageRow>(
    `SELECT post_id, url FROM post_images WHERE post_id = ANY($1) ORDER BY post_id, position`,
    [ids],
  )

  const comments = await query<PostCommentRow>(
    `SELECT id, post_id, author_id_snapshot, content, created_at
       FROM post_comments
      WHERE post_id = ANY($1)
      ORDER BY created_at ASC, id`,
    [ids],
  )

  const likes = await query<{ post_id: string }>(
    `SELECT post_id FROM post_likes WHERE member_id = $1 AND post_id = ANY($2)`,
    [viewerId, ids],
  )

  const imagesByPost = new Map<string, string[]>()
  for (const image of images) {
    const list = imagesByPost.get(image.post_id)
    if (list) list.push(image.url)
    else imagesByPost.set(image.post_id, [image.url])
  }

  const commentsByPost = new Map<string, PostComment[]>()
  for (const comment of comments) {
    const list = commentsByPost.get(comment.post_id)
    const mapped = {
      id: comment.id,
      authorId: comment.author_id_snapshot,
      content: comment.content,
      createdAt: comment.created_at.toISOString(),
    }
    if (list) list.push(mapped)
    else commentsByPost.set(comment.post_id, [mapped])
  }

  const likedByMe = new Set(likes.map((row) => row.post_id))

  return rows.map((row) => {
    const imageUrls = imagesByPost.get(row.id)
    return {
      id: row.id,
      // O snapshot preserva o autor mesmo se a conta for excluída (LGPD).
      authorId: row.author_id_snapshot,
      content: row.content,
      ...(imageUrls && imageUrls.length > 0 ? { imageUrls } : {}),
      likes: row.likes_count,
      likedByMe: likedByMe.has(row.id),
      comments: commentsByPost.get(row.id) ?? [],
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      ...(row.edited_at ? { editedAt: row.edited_at.toISOString() } : {}),
      status: row.status,
      reportsCount: row.reports_count,
    }
  })
}

/**
 * Busca uma publicação pelo id, em qualquer situação (publicada ou removida).
 *
 * A remoção é lógica: a linha continua no banco para a moderação, então o
 * `404` é reservado para o id que realmente não existe.
 */
async function findPost(postId: string): Promise<PostRow | null> {
  const rows = await query<PostRow>(
    `SELECT id, author_id_snapshot, content, status, likes_count, reports_count,
            edited_at, created_at, updated_at
       FROM posts
      WHERE id = $1`,
    [postId],
  )
  return rows[0] ?? null
}

/**
 * Carrega uma publicação já serializada (fotos, comentários e curtida do observador).
 */
async function loadHydratedPost(
  postId: string,
  viewerId: string,
): Promise<HydratedPost | null> {
  const row = await findPost(postId)
  if (!row) return null
  const [post] = await hydratePosts([row], viewerId)
  return post ?? null
}

/**
 * `POST /posts` — cria uma publicação (texto, fotos ou ambos).
 *
 * A publicação entra no feed como `published` e rende **+3 pontos** de engajamento
 * ao autor. Texto e fotos são gravados na mesma transação: um post sem foto (ou com
 * foto e sem texto) nunca fica pela metade.
 */
export async function createPostHandler(context: RouteContext): Promise<Response> {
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

  const { content, imageUrls } = body as Record<string, unknown>
  if (content !== undefined && content !== null && typeof content !== 'string') {
    return validationErrorResponse('O conteúdo deve ser uma string.')
  }
  const text = typeof content === 'string' ? content.trim() : ''
  if (text.length > MAX_POST_CONTENT) {
    return validationErrorResponse(
      `A publicação não pode passar de ${MAX_POST_CONTENT} caracteres.`,
    )
  }

  const images = normalizeImageUrls(imageUrls)
  if (images === null) {
    return validationErrorResponse(
      `As fotos devem ser uma lista de até ${MAX_POST_IMAGES} URLs.`,
    )
  }

  if (text.length === 0 && images.length === 0) {
    return validationErrorResponse('A publicação precisa de texto ou foto.')
  }

  const pool = getPool()
  if (!pool) return databaseUnavailable()

  const id = generateToken()
  const now = new Date().toISOString()

  await withTransaction(pool, async (client) => {
    await client.query(
      `INSERT INTO posts (
         id, author_id, author_id_snapshot, content, status,
         likes_count, reports_count, created_at, updated_at
       ) VALUES ($1, $2, $2, $3, 'published', 0, 0, $4, $4)`,
      [id, memberId, text, now],
    )

    for (const [position, url] of images.entries()) {
      await client.query(
        `INSERT INTO post_images (post_id, url, position) VALUES ($1, $2, $3)`,
        [id, url, position],
      )
    }

    await recordEngagementEvent(
      { memberId, type: 'post', referenceId: id, occurredAt: now },
      client,
    )
  })

  return json(
    {
      id,
      authorId: memberId,
      content: text,
      ...(images.length > 0 ? { imageUrls: images } : {}),
      likes: 0,
      likedByMe: false,
      comments: [],
      createdAt: now,
      updatedAt: now,
      status: 'published',
      reportsCount: 0,
    },
    201,
  )
}

/**
 * `PUT /posts/:postId` — edita uma publicação (apenas o autor).
 *
 * O texto e as fotos são atualizados **independentemente**: quem edita só o texto
 * não perde as fotos, e quem troca as fotos não apaga o texto. O campo `editedAt`
 * passa a existir a partir da primeira edição.
 */
export async function updatePostHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const postId = context.params.postId
  if (!postId) {
    return validationErrorResponse('Identificador da publicação não informado.')
  }

  const body = context.body
  if (!body || typeof body !== 'object') {
    return validationErrorResponse('Corpo da requisição inválido.')
  }

  const { content, imageUrls } = body as Record<string, unknown>
  const hasContent = content !== undefined && content !== null
  const hasImages = imageUrls !== undefined && imageUrls !== null
  if (!hasContent && !hasImages) {
    return validationErrorResponse('Informe o texto ou as fotos da publicação.')
  }

  let text: string | null = null
  if (hasContent) {
    if (typeof content !== 'string') {
      return validationErrorResponse('O conteúdo deve ser uma string.')
    }
    text = content.trim()
    if (text.length > MAX_POST_CONTENT) {
      return validationErrorResponse(
        `A publicação não pode passar de ${MAX_POST_CONTENT} caracteres.`,
      )
    }
  }

  let images: string[] | null = null
  if (hasImages) {
    images = normalizeImageUrls(imageUrls)
    if (images === null) {
      return validationErrorResponse(
        `As fotos devem ser uma lista de até ${MAX_POST_IMAGES} URLs.`,
      )
    }
  }

  const existing = await findPost(postId)
  if (!existing) {
    return notFound('Publicação não encontrada.', 'post_not_found')
  }
  if (existing.author_id_snapshot !== memberId) {
    return forbidden(
      'Você só pode editar suas próprias publicações.',
      'not_post_author',
    )
  }

  const pool = getPool()
  if (!pool) return databaseUnavailable()

  const now = new Date().toISOString()

  await withTransaction(pool, async (client) => {
    if (text !== null) {
      await client.query(
        `UPDATE posts
            SET content = $1,
                edited_at = $2,
                updated_at = $2
          WHERE id = $3`,
        [text, now, postId],
      )
    } else {
      await client.query(`UPDATE posts SET edited_at = $1, updated_at = $1 WHERE id = $2`, [
        now,
        postId,
      ])
    }

    if (images !== null) {
      await client.query(`DELETE FROM post_images WHERE post_id = $1`, [postId])
      for (const [position, url] of images.entries()) {
        await client.query(
          `INSERT INTO post_images (post_id, url, position) VALUES ($1, $2, $3)`,
          [postId, url, position],
        )
      }
    }
  })

  const post = await loadHydratedPost(postId, memberId)
  if (!post) {
    return notFound('Publicação não encontrada.', 'post_not_found')
  }

  return json(post, 200)
}

/**
 * `DELETE /posts/:postId` — exclui uma publicação (apenas o autor).
 *
 * A remoção é **lógica**: o conteúdo sai do feed, mas continua no banco para a
 * moderação (é o que o contrato descreve e o que o mock faz).
 */
export async function deletePostHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const postId = context.params.postId
  if (!postId) {
    return validationErrorResponse('Identificador da publicação não informado.')
  }

  const existing = await findPost(postId)
  if (!existing) {
    return notFound('Publicação não encontrada.', 'post_not_found')
  }
  if (existing.author_id_snapshot !== memberId) {
    return forbidden(
      'Você só pode excluir suas próprias publicações.',
      'not_post_author',
    )
  }

  const pool = getPool()
  if (!pool) return databaseUnavailable()

  const now = new Date().toISOString()

  // E5 — exclusão em transação com estorno da pontuação: os eventos de
  // engajamento da publicação (type 'post', do autor) são removidos e o total
  // materializado do autor é decrementado na mesma transação.
  await withTransaction(pool, async (client) => {
    await client.query(
      `UPDATE posts
          SET status = 'removed',
              updated_at = $1
        WHERE id = $2`,
      [now, postId],
    )

    const estorno = await client.query<{ quantity: number }>(
      `DELETE FROM engagement_events
        WHERE member_id = $1
          AND type = 'post'
          AND reference_id = $2
        RETURNING quantity`,
      [memberId, postId],
    )
    const pontos = estorno.rows.reduce((soma, row) => soma + row.quantity, 0)
    if (pontos > 0) {
      await client.query(
        `UPDATE members
            SET engagement_points = GREATEST(0, engagement_points - $1),
                updated_at = $2
          WHERE id = $3`,
        [pontos, now, memberId],
      )
    }
  })

  return noContent()
}

/**
 * `POST /posts/:postId/likes` — curti ou descurti uma publicação (idempotente).
 *
 * O "toggle" é feito com um único `INSERT ... ON CONFLICT DO NOTHING`: se a linha
 * foi inserida, a curtida é nova; se houve conflito, a curtida já existia e o
 * registro é removido. O contador `likes_count` é atualizado na mesma transação
 * da linha de origem — é o que o schema exige.
 *
 * Curtir rende **+1 ponto** de interação (sujeito ao teto de +10 por dia).
 */
export async function likePostHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const postId = context.params.postId
  if (!postId) {
    return validationErrorResponse('Identificador da publicação não informado.')
  }

  const existing = await findPost(postId)
  if (!existing) {
    return notFound('Publicação não encontrada.', 'post_not_found')
  }

  const pool = getPool()
  if (!pool) return databaseUnavailable()

  const now = new Date().toISOString()
  let curtidaNova = false

  await withTransaction(pool, async (client) => {
    const inserted = await client.query(
      `INSERT INTO post_likes (post_id, member_id, created_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (post_id, member_id) DO NOTHING`,
      [postId, memberId, now],
    )

    if (affectedRows(inserted) > 0) {
      curtidaNova = true
      await client.query(
        `UPDATE posts SET likes_count = likes_count + 1 WHERE id = $1`,
        [postId],
      )
      await recordEngagementEvent(
        { memberId, type: 'interaction', referenceId: postId, occurredAt: now },
        client,
      )
      return
    }

    await client.query(`DELETE FROM post_likes WHERE post_id = $1 AND member_id = $2`, [
      postId,
      memberId,
    ])
    await client.query(
      `UPDATE posts SET likes_count = GREATEST(0, likes_count - 1) WHERE id = $1`,
      [postId],
    )
  })

  // F5 — notifica o autor da publicação sobre a nova curtida.
  if (curtidaNova) {
    const alvo = await query<{ author_id: string | null; curtidor: string | null }>(
      `SELECT p.author_id,
              (SELECT c.name FROM members c WHERE c.id = $2) AS curtidor
         FROM posts p
        WHERE p.id = $1`,
      [postId, memberId],
    )
    const autorId = alvo[0]?.author_id
    if (autorId && autorId !== memberId && alvo[0]?.curtidor) {
      await notify(autorId, {
        type: 'curtida',
        payload: { autor: alvo[0].curtidor, postId },
        url: '/feed',
      })
    }
  }

  const post = await loadHydratedPost(postId, memberId)
  if (!post) {
    return notFound('Publicação não encontrada.', 'post_not_found')
  }

  return json(post, 200)
}

/**
 * `POST /posts/:postId/comments` — comenta uma publicação.
 *
 * O comentário rende **+1 ponto** de interação ao autor (sujeito ao teto diário),
 * e a publicação passa a ter `updatedAt` mais recente — como no mock.
 */
export async function createCommentHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const postId = context.params.postId
  if (!postId) {
    return validationErrorResponse('Identificador da publicação não informado.')
  }

  const body = context.body
  if (!body || typeof body !== 'object') {
    return validationErrorResponse('Corpo da requisição inválido.')
  }

  const content = (body as Record<string, unknown>).content
  if (typeof content !== 'string') {
    return validationErrorResponse('O comentário deve ser uma string.')
  }
  const text = content.trim()
  if (text.length < 1 || text.length > MAX_COMMENT_CONTENT) {
    return validationErrorResponse(
      `O comentário deve ter entre 1 e ${MAX_COMMENT_CONTENT} caracteres.`,
    )
  }

  const existing = await findPost(postId)
  if (!existing) {
    return notFound('Publicação não encontrada.', 'post_not_found')
  }

  const pool = getPool()
  if (!pool) return databaseUnavailable()

  const now = new Date().toISOString()

  await withTransaction(pool, async (client) => {
    await client.query(
      `INSERT INTO post_comments (id, post_id, author_id, author_id_snapshot, content, created_at)
       VALUES ($1, $2, $3, $3, $4, $5)`,
      [generateToken(), postId, memberId, text, now],
    )
    await client.query(`UPDATE posts SET updated_at = $1 WHERE id = $2`, [now, postId])
    await recordEngagementEvent(
      { memberId, type: 'interaction', referenceId: postId, occurredAt: now },
      client,
    )
  })

  // C3: avisa o autor da publicação por Web Push — opt-in (`push_enabled`) e
  // nunca quebra a resposta (falhas são só logadas, dentro da lib).
  const alvo = await query<{ author_id: string | null; comentarista: string | null }>(
    `SELECT p.author_id,
            (SELECT c.name FROM members c WHERE c.id = $2) AS comentarista
       FROM posts p
      WHERE p.id = $1`,
    [postId, memberId],
  )
  const autorId = alvo[0]?.author_id
  if (autorId && autorId !== memberId && alvo[0]?.comentarista) {
    // F5 — grava a notificação na área do autor (além do push da C3).
    await notify(autorId, {
      type: 'comentario',
      payload: {
        autor: alvo[0].comentarista,
        trecho: text.slice(0, 80),
        postId,
      },
      url: '/feed',
    })
    await sendPushToMember(autorId, {
      title: 'Novo comentário',
      body: `${alvo[0].comentarista} comentou na sua publicação: ${text.slice(0, 80)}`,
      url: '/feed',
      tag: 'comentario',
    })
  }

  const post = await loadHydratedPost(postId, memberId)
  if (!post) {
    return notFound('Publicação não encontrada.', 'post_not_found')
  }

  return json(post, 200)
}

/**
 * `POST /posts/:postId/reports` — registra uma denúncia sobre a publicação.
 *
 * A denúncia entra na fila de moderação (`content_reports`) e o contador
 * `reports_count` da publicação é incrementado na mesma transação — como o schema
 * exige para o total materializado.
 */
export async function reportPostHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const postId = context.params.postId
  if (!postId) {
    return validationErrorResponse('Identificador da publicação não informado.')
  }

  const body = context.body
  if (!body || typeof body !== 'object') {
    return validationErrorResponse('Corpo da requisição inválido.')
  }

  const { reason, details } = body as Record<string, unknown>
  if (typeof reason !== 'string' || !REPORT_REASONS.includes(reason as (typeof REPORT_REASONS)[number])) {
    return validationErrorResponse(
      `Motivo inválido. Use ${REPORT_REASONS.map((item) => `\`${item}\``).join(', ')}.`,
    )
  }
  if (
    details !== undefined &&
    details !== null &&
    (typeof details !== 'string' || details.length > MAX_COMMENT_CONTENT)
  ) {
    return validationErrorResponse(
      `O detalhe da denúncia deve ter no máximo ${MAX_COMMENT_CONTENT} caracteres.`,
    )
  }

  const existing = await findPost(postId)
  if (!existing) {
    return notFound('Publicação não encontrada.', 'post_not_found')
  }

  const pool = getPool()
  if (!pool) return databaseUnavailable()

  const id = generateToken()
  const now = new Date().toISOString()

  await withTransaction(pool, async (client) => {
    await client.query(
      `INSERT INTO content_reports (
         id, target_type, target_id, reporter_id, reporter_id_snapshot,
         reason, details, status, created_at
       ) VALUES ($1, 'post', $2, $3, $3, $4, $5, 'open', $6)`,
      [id, postId, memberId, reason, details ?? null, now],
    )
    await client.query(
      `UPDATE posts SET reports_count = reports_count + 1 WHERE id = $1`,
      [postId],
    )
  })

  return json(
    {
      id,
      targetType: 'post',
      targetId: postId,
      reporterId: memberId,
      reason,
      ...(typeof details === 'string' && details.length > 0 ? { details } : {}),
      status: 'open',
      createdAt: now,
    },
    201,
  )
}
