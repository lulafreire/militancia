import { parseEnv } from '../lib/env.js'
import { json, noContent, validationErrorResponse } from '../lib/http.js'
import { validateAccessToken } from '../lib/auth.js'
import { buildPaginationMeta } from '../lib/pagination.js'
import type { RouteContext } from '../lib/types.js'
import { getPool, query } from '../lib/db.js'

/**
 * Rotas da área de notificações (Trilha F5).
 *
 * Cada militante vê apenas as **suas** notificações (comentários, curtidas,
 * eventos de interesse/proximidade, chat, interações). A leitura é por
 * notificação (idempotente) ou em lote ("marcar todas").
 */

const NOTIFICATIONS_MAX_PAGE_SIZE = 50

/** Linha da tabela `notifications`. */
interface NotificationRow {
  id: string
  type: string
  payload: Record<string, unknown>
  url: string
  read_at: Date | null
  created_at: Date
}

/** Identifica o membro logado a partir do token de acesso. */
async function currentMemberId(context: RouteContext): Promise<string | null> {
  const authHeader = context.request.headers.get('authorization') ?? ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!bearer) return null
  return validateAccessToken(bearer)
}

/** `GET /notifications?page=&pageSize=` — lista paginada + não lidas. */
export async function listNotificationsHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return json({ message: 'Token de acesso não informado.', code: 'missing_access_token' }, 401)
  }

  if (!getPool()) return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)

  let page = 1
  let pageSize = 20
  const pageParam = context.url.searchParams.get('page')
  const sizeParam = context.url.searchParams.get('pageSize')
  if (pageParam !== null) {
    page = Number(pageParam)
    if (!Number.isInteger(page) || page < 1) {
      return validationErrorResponse('O `page` deve ser um inteiro maior ou igual a 1.')
    }
  }
  if (sizeParam !== null) {
    pageSize = Number(sizeParam)
    if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > NOTIFICATIONS_MAX_PAGE_SIZE) {
      return validationErrorResponse(`O \`pageSize\` deve ser um inteiro entre 1 e ${NOTIFICATIONS_MAX_PAGE_SIZE}.`)
    }
  }

  const offset = (page - 1) * pageSize
  const rows = await query<NotificationRow>(
    `SELECT id, type, payload, url, read_at, created_at
       FROM notifications
      WHERE member_id = $1
      ORDER BY created_at DESC
      LIMIT $2 OFFSET $3`,
    [memberId, pageSize, offset],
  )

  const total = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM notifications WHERE member_id = $1`,
    [memberId],
  )
  const unread = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
       FROM notifications
      WHERE member_id = $1
        AND read_at IS NULL`,
    [memberId],
  )


  const items = rows.map((row) => ({
    id: row.id,
    type: row.type,
    payload: row.payload,
    url: row.url,
    ...(row.read_at ? { readAt: row.read_at.toISOString() } : {}),
    createdAt: row.created_at.toISOString(),
  }))

  return json({
    items,
    unreadCount: Number(unread[0]?.count ?? 0),
    pagination: buildPaginationMeta(page, pageSize, Number(total[0]?.count ?? 0)),
  })
}

/** `POST /notifications/{notificationId}/read` — marca uma notificação como lida (idempotente). */
export async function markNotificationReadHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return json({ message: 'Token de acesso não informado.', code: 'missing_access_token' }, 401)
  }

  if (!getPool()) return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)

  const notificationId = context.params.notificationId
  if (!notificationId) {
    return validationErrorResponse('Identificador da notificação não informado.')
  }

  await query(
    `UPDATE notifications
        SET read_at = COALESCE(read_at, NOW())
      WHERE id = $1
        AND member_id = $2`,
    [notificationId, memberId],
  )

  return noContent()
}

/** `POST /notifications/read-all` — marca todas como lidas. */
export async function markAllNotificationsReadHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return json({ message: 'Token de acesso não informado.', code: 'missing_access_token' }, 401)
  }

  if (!getPool()) return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)

  await query(
    `UPDATE notifications
        SET read_at = COALESCE(read_at, NOW())
      WHERE member_id = $1
        AND read_at IS NULL`,
    [memberId],
  )

  return noContent()
}
