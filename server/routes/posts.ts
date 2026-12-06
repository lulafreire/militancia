import { parseEnv } from '../lib/env.js'
import { json } from '../lib/http.js'
import { validateAccessToken } from '../lib/auth.js'
import type { RouteContext } from '../lib/types.js'
import { query } from '../lib/db.js'
import { buildPaginationMeta, parsePagination } from '../lib/pagination.js'

/** Tamanho de página padrão do feed (o mesmo do front). */
const FEED_DEFAULT_PAGE_SIZE = 8

/** Teto do tamanho de página do feed (o mesmo do front). */
const FEED_MAX_PAGE_SIZE = 50

/** Linha de publicação do banco. */
interface PostRow {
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

  const countRows = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM posts WHERE status = 'published'`,
    [],
  )
  const total = Number(countRows[0]?.count ?? 0)

  const rows = await query<PostRow>(
    `SELECT id, author_id_snapshot, content, status, likes_count, reports_count,
            edited_at, created_at, updated_at
       FROM posts
      WHERE status = 'published'
      ORDER BY created_at DESC, id
      LIMIT $1 OFFSET $2`,
    [pageSize, offset],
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
 */
async function hydratePosts(
  rows: PostRow[],
  viewerId: string,
): Promise<
  {
    id: string
    authorId: string
    content: string
    imageUrls?: string[]
    likes: number
    likedByMe: boolean
    comments: { id: string; authorId: string; content: string; createdAt: string }[]
    createdAt: string
    updatedAt: string
    editedAt?: string
    status: string
    reportsCount: number
  }[]
> {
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

  const commentsByPost = new Map<
    string,
    { id: string; authorId: string; content: string; createdAt: string }[]
  >()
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
