import { parseEnv } from '../lib/env.js'
import { json, noContent, validationErrorResponse } from '../lib/http.js'
import { query, withTransaction, getPool } from '../lib/db.js'
import { requireAdmin } from '../lib/authorization.js'
import { auditInputFrom, listAuditEntries, recordAudit } from '../lib/audit.js'
import { ENGAGEMENT_LEVELS, getEngagementLevel } from '../lib/engagement.js'
import type { RouteContext } from '../lib/types.js'
import type {
  AdminMetrics,
  AdminSummary,
  ContentReport,
  Member,
  MemberRole,
  MemberSummary,
  PaginationMeta,
  ReportStatus,
} from '../../src/core/types/domain.js'

/**
 * Painel administrativo no servidor (sprint B6).
 *
 * Cada rota:
 *
 * 1. exige sessão válida **e** papel `admin` (`requireAdmin`) — devolve `401` sem
 *    sessão e `403` para papéis insuficientes;
 * 2. valida a entrada e devolve `400` quando o corpo/query não bate com o contrato;
 * 3. grava a ação sensível na trilha de auditoria, na mesma transação da alteração.
 */

/** Linha de `members` usada nas consultas do painel. */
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
}

/** Linha de `content_reports`. */
interface ReportRow {
  id: string
  target_type: string
  target_id: string
  reporter_id_snapshot: string
  reason: string
  details: string | null
  status: string
  resolved_at: Date | null
  resolved_by: string | null
  created_at: Date
}

/** Linha de contagem agregada. */
interface CountRow {
  count: string
}

/** Converte uma linha `members` na projeção pública (`MemberSummary`). */
function toMemberSummary(row: MemberRow): MemberSummary {
  return {
    id: row.id,
    name: row.name,
    role: row.role as MemberRole,
    city: row.city,
    state: row.state,
    ...(row.avatar_url ? { avatarUrl: row.avatar_url } : {}),
    mapPrecision: row.map_precision as MemberSummary['mapPrecision'],
    engagementPoints: row.engagement_points,
    ...(row.bio ? { bio: row.bio } : {}),
  }
}

/** Converte uma linha `members` no tipo completo (`Member`). */
function toMember(row: MemberRow): Member {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role as MemberRole,
    city: row.city,
    state: row.state,
    ...(row.avatar_url ? { avatarUrl: row.avatar_url } : {}),
    lat: row.lat ?? 0,
    lng: row.lng ?? 0,
    mapPrecision: row.map_precision as Member['mapPrecision'],
    engagementPoints: row.engagement_points,
    ...(row.bio ? { bio: row.bio } : {}),
    joinedAt: row.joined_at.toISOString(),
    onboardingCompleted: row.onboarding_completed,
  }
}

/** Converte uma linha `content_reports` no tipo do contrato. */
function toContentReport(row: ReportRow): ContentReport {
  return {
    id: row.id,
    targetType: row.target_type as ContentReport['targetType'],
    targetId: row.target_id,
    reporterId: row.reporter_id_snapshot,
    reason: row.reason as ContentReport['reason'],
    ...(row.details ? { details: row.details } : {}),
    status: row.status as ReportStatus,
    createdAt: row.created_at.toISOString(),
    ...(row.resolved_at ? { resolvedAt: row.resolved_at.toISOString() } : {}),
    ...(row.resolved_by ? { resolvedBy: row.resolved_by } : {}),
  }
}

/** Colunas de `members` usadas no painel. */
const MEMBER_COLUMNS = `id, name, email, role, city, state, avatar_url, lat, lng,
       map_precision, engagement_points, bio, joined_at, onboarding_completed`

/**
 * Lê um inteiro de query string dentro de um intervalo, com valor padrão.
 * Devolve `null` quando o valor é inválido (a rota responde `400`).
 */
function readInt(raw: string | null, fallback: number, min: number, max: number): number | null {
  if (raw === null || raw.trim() === '') return fallback
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return null
  return parsed
}

/** `GET /admin/summary` — indicadores do painel. */
export async function getAdminSummaryHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireAdmin(context)
  if (!auth.ok) return auth.response

  const [members, posts, events, rsvps] = await Promise.all([
    query<CountRow>(`SELECT COUNT(*)::text AS count FROM members WHERE deleted_at IS NULL`),
    query<CountRow>(`SELECT COUNT(*)::text AS count FROM posts WHERE status = 'published'`),
    query<CountRow>(`SELECT COUNT(*)::text AS count FROM events`),
    query<CountRow>(
      `SELECT (
         (SELECT COALESCE(SUM(base_rsvp_count), 0) FROM events) +
         (SELECT COUNT(*) FROM rsvps WHERE status = 'confirmed') +
         (SELECT COUNT(*) FROM public_rsvps WHERE deleted_at IS NULL)
       )::text AS count`,
    ),
  ])

  // Top 5 militants por pontos, com o nível de engajamento correspondente.
  const topRows = await query<MemberRow>(
    `SELECT ${MEMBER_COLUMNS}
       FROM members
      WHERE deleted_at IS NULL
      ORDER BY engagement_points DESC, name
      LIMIT 5`,
  )
  const topMilitants = topRows.map((row) => ({
    member: toMember(row),
    points: row.engagement_points,
    level: getEngagementLevel(row.engagement_points).id,
  }))

  // Top 5 autores por número de publicações publicadas.
  const authorRows = await query<{ name: string; posts: string }>(
    `SELECT m.name AS name, COUNT(p.id)::text AS posts
       FROM posts p
       JOIN members m ON m.id = p.author_id
      WHERE p.status = 'published'
      GROUP BY m.id, m.name
      HAVING COUNT(p.id) > 0
      ORDER BY COUNT(p.id) DESC, m.name
      LIMIT 5`,
  )
  const postsByAuthor = authorRows.map((row) => ({
    name: row.name,
    posts: Number(row.posts),
  }))

  // Distribuição por nível de engajamento (usa os mesmos cortes do front).
  const levelRows = await query<{ level: string; count: string }>(
    `SELECT level, COUNT(*)::text AS count
       FROM (
         SELECT CASE
           WHEN engagement_points >= 1000 THEN 'lider'
           WHEN engagement_points >= 500 THEN 'platina'
           WHEN engagement_points >= 250 THEN 'ouro'
           WHEN engagement_points >= 100 THEN 'prata'
           ELSE 'bronze'
         END AS level
           FROM members
          WHERE deleted_at IS NULL
       ) grouped
      GROUP BY level`,
  )
  const levelCounts = new Map(levelRows.map((row) => [row.level, Number(row.count)]))
  const membersByLevel = ENGAGEMENT_LEVELS.map((level) => ({
    level: level.label,
    count: levelCounts.get(level.id) ?? 0,
    color: level.color,
  }))

  const summary: AdminSummary = {
    totalMembers: Number(members[0]?.count ?? 0),
    totalPosts: Number(posts[0]?.count ?? 0),
    totalEvents: Number(events[0]?.count ?? 0),
    totalRsvps: Number(rsvps[0]?.count ?? 0),
    topMilitants,
    postsByAuthor,
    membersByLevel,
  }

  return json(summary, 200)
}

/** `GET /admin/members` — lista paginada de militantes para gestão de papéis. */
export async function listAdminMembersHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireAdmin(context)
  if (!auth.ok) return auth.response

  const page = readInt(context.url.searchParams.get('page'), 1, 1, Number.MAX_SAFE_INTEGER)
  const pageSize = readInt(context.url.searchParams.get('pageSize'), 20, 1, 100)
  if (page === null || pageSize === null) {
    return validationErrorResponse('Os parâmetros `page` e `pageSize` devem ser inteiros válidos.')
  }

  const conditions: string[] = ['deleted_at IS NULL']
  const values: unknown[] = []
  let paramIndex = 1

  const search = context.url.searchParams.get('q')?.trim()
  if (search) {
    conditions.push(
      `(name ILIKE $${paramIndex} OR email ILIKE $${paramIndex} OR city ILIKE $${paramIndex})`,
    )
    values.push(`%${search}%`)
    paramIndex += 1
  }

  const role = context.url.searchParams.get('role')
  if (role) {
    if (!['militante', 'coordenador', 'admin'].includes(role)) {
      return validationErrorResponse('Papel inválido. Use `militante`, `coordenador` ou `admin`.')
    }
    conditions.push(`role = $${paramIndex}`)
    values.push(role)
    paramIndex += 1
  }

  const where = conditions.join(' AND ')

  const totals = await query<CountRow>(
    `SELECT COUNT(*)::text AS count FROM members WHERE ${where}`,
    values,
  )
  const total = Number(totals[0]?.count ?? 0)

  const rows = await query<MemberRow>(
    `SELECT ${MEMBER_COLUMNS}
       FROM members
      WHERE ${where}
      ORDER BY name
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
    [...values, pageSize, (page - 1) * pageSize],
  )

  const pagination: PaginationMeta = {
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  }

  return json({ items: rows.map(toMemberSummary), pagination }, 200)
}

/** `PATCH /admin/members/:memberId/role` — altera o papel de um militante (auditado). */
export async function updateMemberRoleHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireAdmin(context)
  if (!auth.ok) return auth.response

  const memberId = context.params.memberId
  if (!memberId) {
    return validationErrorResponse('Identificador do membro não informado.')
  }

  const body = context.body as Record<string, unknown> | undefined
  const role = body?.role
  if (typeof role !== 'string' || !['militante', 'coordenador', 'admin'].includes(role)) {
    return validationErrorResponse('Papel inválido. Use `militante`, `coordenador` ou `admin`.')
  }

  const current = await query<MemberRow>(
    `SELECT ${MEMBER_COLUMNS} FROM members WHERE id = $1 AND deleted_at IS NULL`,
    [memberId],
  )
  const existing = current[0]
  if (!existing) {
    return json({ message: 'Membro não encontrado.', code: 'member_not_found' }, 404)
  }

  const pool = getPool()
  if (!pool) {
    return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
  }

  const updated = await withTransaction(pool, async (client) => {
    const result = await client.query(
      `UPDATE members
          SET role = $1
        WHERE id = $2
          AND deleted_at IS NULL
        RETURNING ${MEMBER_COLUMNS}`,
      [role, memberId],
    )
    const row = result.rows[0] as MemberRow | undefined
    if (!row) return null

    // A alteração de papel é sensível: fica registrada na trilha de auditoria.
    await recordAudit(
      auditInputFrom(context, auth.actor, {
        action: 'member.role.update',
        targetType: 'member',
        targetId: memberId,
        details: `${existing.role} → ${role}`,
      }),
      client,
    )
    return row
  })

  if (!updated) {
    return json({ message: 'Membro não encontrado.', code: 'member_not_found' }, 404)
  }

  return json(toMemberSummary(updated), 200)
}

/** `GET /admin/reports` — lista as denúncias de conteúdo. */
export async function listReportsHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireAdmin(context)
  if (!auth.ok) return auth.response

  const rows = await query<ReportRow>(
    `SELECT id, target_type, target_id, reporter_id_snapshot, reason,
            details, status, resolved_at, resolved_by, created_at
       FROM content_reports
      ORDER BY created_at DESC, id DESC`,
  )

  return json(rows.map(toContentReport), 200)
}

/** `PATCH /admin/reports/:reportId` — resolve (ou descarta) uma denúncia (auditado). */
export async function updateReportHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireAdmin(context)
  if (!auth.ok) return auth.response

  const reportId = context.params.reportId
  if (!reportId) {
    return validationErrorResponse('Identificador da denúncia não informado.')
  }

  const body = context.body as Record<string, unknown> | undefined
  const status = body?.status
  if (typeof status !== 'string' || !['resolved', 'dismissed'].includes(status)) {
    return validationErrorResponse('Situação inválida. Use `resolved` ou `dismissed`.')
  }

  const pool = getPool()
  if (!pool) {
    return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
  }

  const updated = await withTransaction(pool, async (client) => {
    const result = await client.query(
      `UPDATE content_reports
          SET status = $1,
              resolved_at = NOW(),
              resolved_by = $2
        WHERE id = $3
        RETURNING id, target_type, target_id, reporter_id_snapshot, reason,
                  details, status, resolved_at, resolved_by, created_at`,
      [status, auth.actor.id, reportId],
    )
    const row = result.rows[0] as ReportRow | undefined
    if (!row) return null

    await recordAudit(
      auditInputFrom(context, auth.actor, {
        action: `report.${status}`,
        targetType: 'report',
        targetId: reportId,
      }),
      client,
    )
    return row
  })

  if (!updated) {
    return json({ message: 'Denúncia não encontrada.', code: 'report_not_found' }, 404)
  }

  return json(toContentReport(updated), 200)
}

/** `POST /admin/posts/:postId/moderation` — remove ou restaura uma publicação (auditado). */
export async function moderatePostHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireAdmin(context)
  if (!auth.ok) return auth.response

  const postId = context.params.postId
  if (!postId) {
    return validationErrorResponse('Identificador da publicação não informado.')
  }

  const body = context.body as Record<string, unknown> | undefined
  const action = body?.action
  if (typeof action !== 'string' || !['remove', 'restore'].includes(action)) {
    return validationErrorResponse('Ação inválida. Use `remove` ou `restore`.')
  }

  const status = action === 'remove' ? 'removed' : 'published'

  const pool = getPool()
  if (!pool) {
    return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
  }

  const updated = await withTransaction(pool, async (client) => {
    const result = await client.query(
      `UPDATE posts
          SET status = $1
        WHERE id = $2
        RETURNING id`,
      [status, postId],
    )
    if (result.rows.length === 0) return false

    await recordAudit(
      auditInputFrom(context, auth.actor, {
        action: `post.${action}`,
        targetType: 'post',
        targetId: postId,
      }),
      client,
    )
    return true
  })

  if (!updated) {
    return json({ message: 'Publicação não encontrada.', code: 'post_not_found' }, 404)
  }

  return noContent()
}

/** `GET /admin/metrics` — séries temporais do painel (RSVP, crescimento e publicações). */
export async function getAdminMetricsHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireAdmin(context)
  if (!auth.ok) return auth.response

  const from = context.url.searchParams.get('from')
  const to = context.url.searchParams.get('to')
  if (!from || !to) {
    return validationErrorResponse('Os parâmetros `from` e `to` são obrigatórios.')
  }
  const fromMs = Date.parse(from)
  const toMs = Date.parse(to)
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) {
    return validationErrorResponse('Os parâmetros `from` e `to` devem ser datas válidas.')
  }
  if (fromMs > toMs) {
    return validationErrorResponse('O início do período (`from`) deve ser anterior ao fim (`to`).')
  }

  const [rsvpRows, memberRows, postRows] = await Promise.all([
    query<{ date: string; count: string }>(
      `SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
              COUNT(*)::text AS count
         FROM rsvps
        WHERE status = 'confirmed'
          AND created_at >= $1
          AND created_at <= $2
        GROUP BY date
        ORDER BY date`,
      [from, to],
    ),
    query<{ date: string; count: string }>(
      `SELECT to_char(joined_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
              COUNT(*)::text AS count
         FROM members
        WHERE deleted_at IS NULL
          AND joined_at >= $1
          AND joined_at <= $2
        GROUP BY date
        ORDER BY date`,
      [from, to],
    ),
    query<{ date: string; count: string }>(
      `SELECT to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS date,
              COUNT(*)::text AS count
         FROM posts
        WHERE created_at >= $1
          AND created_at <= $2
        GROUP BY date
        ORDER BY date`,
      [from, to],
    ),
  ])

  const metrics: AdminMetrics = {
    from,
    to,
    rsvpByDay: buildDaySeries(from, to, rsvpRows),
    memberGrowth: buildDaySeries(from, to, memberRows),
    postsByDay: buildDaySeries(from, to, postRows),
  }

  return json(metrics, 200)
}

/**
 * `GET /admin/audit` — registro de auditoria das ações administrativas.
 *
 * As entradas são gravadas pelo servidor em `audit_log` (tabela que sobrevive à remoção
 * do membro). O painel exibe as mais recentes primeiro.
 */
export async function listAuditEntriesHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireAdmin(context)
  if (!auth.ok) return auth.response

  return json(await listAuditEntries(), 200)
}

/**
 * Preenche os dias sem registro com zero.
 *
 * Sem isso, o gráfico do painel teria buracos nos dias sem atividade. O intervalo é
 * limitado a 366 dias para não gerar séries enormes.
 */
function buildDaySeries(
  from: string,
  to: string,
  rows: Array<{ date: string; count: string }>,
): Array<{ date: string; count: number }> {
  const counts = new Map(rows.map((row) => [row.date, Number(row.count)]))
  const series: Array<{ date: string; count: number }> = []

  const cursor = new Date(`${from.slice(0, 10)}T00:00:00.000Z`)
  const end = new Date(`${to.slice(0, 10)}T00:00:00.000Z`)
  for (let guard = 0; guard <= 366 && cursor <= end; guard += 1) {
    const key = cursor.toISOString().slice(0, 10)
    series.push({ date: key, count: counts.get(key) ?? 0 })
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }

  return series
}
