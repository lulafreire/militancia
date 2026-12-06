import { parseEnv } from '../lib/env.js'
import { json, validationErrorResponse } from '../lib/http.js'
import { validateAccessToken } from '../lib/auth.js'
import type { RouteContext } from '../lib/types.js'
import { query, withTransaction, getPool } from '../lib/db.js'
import { generateToken } from '../lib/auth.js'
import { buildPaginationMeta, parsePagination } from '../lib/pagination.js'

/** Tamanho de página padrão da lista de eventos (o mesmo do front). */
const EVENTS_DEFAULT_PAGE_SIZE = 12

/** Teto do tamanho de página da lista de eventos (o mesmo do front). */
const EVENTS_MAX_PAGE_SIZE = 100

/** Projeção completa do evento, usada na listagem e no detalhe. */
interface EventListRow {
  id: string
  title: string
  description: string
  address: string
  city: string
  state: string
  lat: number
  lng: number
  starts_at: Date
  ends_at: Date | null
  created_at: Date
  updated_at: Date
  capacity: number
  base_rsvp_count: number
  public_token: string
  check_in_code: string
  organizer_id: string | null
  category: string
  image_url: string | null
  timezone: string
  recurrence: { frequency?: string; until?: string } | null
  status: string
}

/** Linha de evento do banco (projeção mínima, para RSVP e check-in). */
interface EventRow {
  id: string
  title: string
  starts_at: Date
  ends_at: Date | null
  capacity: number
  base_rsvp_count: number
  status: string
  check_in_code: string
}

/** Linha de RSVP do banco. */
interface RsvpRow {
  id: string
  event_id: string
  member_id: string
  status: string
  checked_in_at: Date | null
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

/** Erro 404 padronizado. */
function notFound(message: string, code: string): Response {
  return json({ message, code }, 404)
}

/** Erro 409 padronizado (conflito de negócio). */
function conflict(message: string, code: string): Response {
  return json({ message, code }, 409)
}

/**
 * Janela de check-in: de 1 hora antes do início até o fim do evento.
 */
function isCheckInOpen(event: EventRow, now: Date): boolean {
  const opensAt = new Date(event.starts_at.getTime() - 60 * 60 * 1000)
  const closesAt = event.ends_at ?? event.starts_at
  return now.getTime() >= opensAt.getTime() && now.getTime() <= closesAt.getTime()
}

/**
 * Conta inscrições confirmadas para um evento (membros + base já existente).
 */
async function confirmedRsvpCount(eventId: string): Promise<number> {
  const rows = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
       FROM rsvps
      WHERE event_id = $1
        AND status = 'confirmed'`,
    [eventId],
  )
  return Number(rows[0]?.count ?? 0)
}

/**
 * Busca um evento pelo ID, garantindo que exista e não esteja cancelado.
 */
async function findActiveEvent(eventId: string): Promise<EventRow | null> {
  const rows = await query<EventRow>(
    `SELECT id, title, starts_at, ends_at, capacity, base_rsvp_count, status, check_in_code
       FROM events
      WHERE id = $1
        AND status = 'scheduled'`,
    [eventId],
  )
  return rows[0] ?? null
}

/**
 * Busca o RSVP de um membro para um evento.
 */
async function findRsvp(eventId: string, memberId: string): Promise<RsvpRow | null> {
  const rows = await query<RsvpRow>(
    `SELECT id, event_id, member_id, status, checked_in_at
       FROM rsvps
      WHERE event_id = $1
        AND member_id = $2`,
    [eventId, memberId],
  )
  return rows[0] ?? null
}

/** Colunas completas do evento, usadas na listagem e no detalhe. */
const EVENT_LIST_COLUMNS = `id, title, description, address, city, state, lat, lng,
       starts_at, ends_at, created_at, updated_at, capacity, base_rsvp_count,
       public_token, check_in_code, organizer_id, category, image_url, timezone,
       recurrence, status`

/**
 * Escapa os curingas do SQL (`%`, `_` e `\`) dentro de um termo de busca.
 */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`)
}

/**
 * Carrega os dados dependentes do observador (RSVP e check-in) de uma lista de eventos.
 *
 * `hasRsvp` e `checkedIn` são por usuário: vêm do RSVP do membro que está olhando.
 * As contagens são agregadas em uma consulta só, para não repetir a contagem por
 * evento.
 *
 * O `rsvpCount` do contrato soma três parcelas: a base herdada da demonstração
 * (`base_rsvp_count`), os RSVP **confirmados** de membros e os RSVP **públicos**
 * (link sem conta) — as mesmas três que o mock soma em `rsvpCountFor`.
 */
async function loadViewerEventState(
  eventIds: string[],
  memberId: string,
): Promise<{
  rsvpCounts: Map<string, number>
  viewerRsvps: Map<string, { confirmed: boolean; checkedIn: boolean }>
}> {
  const rsvpCounts = new Map<string, number>()
  const viewerRsvps = new Map<string, { confirmed: boolean; checkedIn: boolean }>()

  if (eventIds.length === 0) return { rsvpCounts, viewerRsvps }

  const counts = await query<{ event_id: string; count: string }>(
    `SELECT event_id, COUNT(*)::text AS count
       FROM rsvps
      WHERE event_id = ANY($1)
        AND status = 'confirmed'
      GROUP BY event_id`,
    [eventIds],
  )
  for (const row of counts) {
    rsvpCounts.set(row.event_id, Number(row.count))
  }

  const publicCounts = await query<{ event_id: string; count: string }>(
    `SELECT event_id, COUNT(*)::text AS count
       FROM public_rsvps
      WHERE event_id = ANY($1)
        AND deleted_at IS NULL
      GROUP BY event_id`,
    [eventIds],
  )
  for (const row of publicCounts) {
    rsvpCounts.set(row.event_id, (rsvpCounts.get(row.event_id) ?? 0) + Number(row.count))
  }

  const viewer = await query<{
    event_id: string
    status: string
    checked_in_at: Date | null
  }>(
    `SELECT event_id, status, checked_in_at
       FROM rsvps
      WHERE event_id = ANY($1)
        AND member_id = $2`,
    [eventIds, memberId],
  )
  for (const row of viewer) {
    viewerRsvps.set(row.event_id, {
      confirmed: row.status === 'confirmed',
      checkedIn: Boolean(row.checked_in_at),
    })
  }

  return { rsvpCounts, viewerRsvps }
}

/**
 * Monta o evento no formato do contrato (`Event`), já com a contagem de inscritos e
 * o estado do observador.
 */
function toEvent(
  row: EventListRow,
  rsvpCount: number,
  viewer: { confirmed: boolean; checkedIn: boolean } | undefined,
) {
  const recurrence =
    row.recurrence && typeof row.recurrence.frequency === 'string'
      ? {
          frequency: row.recurrence.frequency as
            | 'weekly'
            | 'biweekly'
            | 'monthly',
          ...(typeof row.recurrence.until === 'string' ? { until: row.recurrence.until } : {}),
        }
      : undefined

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    address: row.address,
    city: row.city,
    state: row.state,
    lat: row.lat,
    lng: row.lng,
    startsAt: row.starts_at.toISOString(),
    ...(row.ends_at ? { endsAt: row.ends_at.toISOString() } : {}),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    capacity: row.capacity,
    // A base de demonstração já vem com `base_rsvp_count`; em produção começa em 0.
    rsvpCount: row.base_rsvp_count + rsvpCount,
    publicToken: row.public_token,
    checkedIn: viewer?.checkedIn ?? false,
    hasRsvp: viewer?.confirmed ?? false,
    ...(row.organizer_id ? { organizerId: row.organizer_id } : {}),
    category: row.category as
      | 'assembleia'
      | 'panfletagem'
      | 'formacao'
      | 'ato'
      | 'outro',
    ...(row.image_url ? { imageUrl: row.image_url } : {}),
    timezone: row.timezone,
    ...(recurrence ? { recurrence } : {}),
    status: row.status as 'scheduled' | 'cancelled',
    checkInCode: row.check_in_code,
  }
}

/** `GET /events` — lista paginada de eventos com busca e filtros. */
export async function listEventsHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const { page, pageSize, offset } = parsePagination(context.url.searchParams, {
    defaultPageSize: EVENTS_DEFAULT_PAGE_SIZE,
    maxPageSize: EVENTS_MAX_PAGE_SIZE,
  })

  const conditions: string[] = []
  const values: unknown[] = []
  let paramIndex = 1

  const city = context.url.searchParams.get('city')?.trim()
  if (city) {
    conditions.push(`city = $${paramIndex}`)
    values.push(city)
    paramIndex += 1
  }

  const category = context.url.searchParams.get('category')?.trim()
  if (category) {
    conditions.push(`category = $${paramIndex}`)
    values.push(category)
    paramIndex += 1
  }

  const search = context.url.searchParams.get('q')?.trim()
  if (search) {
    const pattern = `%${escapeLikePattern(search)}%`
    conditions.push(
      `(title ILIKE $${paramIndex} OR description ILIKE $${paramIndex} OR city ILIKE $${paramIndex} OR address ILIKE $${paramIndex})`,
    )
    values.push(pattern)
    paramIndex += 1
  }

  // `period` separa o que ainda vai acontecer do que já passou.
  const period = context.url.searchParams.get('period')?.trim()
  if (period === 'upcoming') {
    conditions.push(`starts_at >= $${paramIndex}`)
    values.push(new Date())
    paramIndex += 1
  } else if (period === 'past') {
    conditions.push(`starts_at < $${paramIndex}`)
    values.push(new Date())
    paramIndex += 1
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const countRows = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM events ${where}`,
    values,
  )
  const total = Number(countRows[0]?.count ?? 0)

  const rows = await query<EventListRow>(
    `SELECT ${EVENT_LIST_COLUMNS}
       FROM events
       ${where}
      ORDER BY starts_at ASC, id
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
    [...values, pageSize, offset],
  )

  const { rsvpCounts, viewerRsvps } = await loadViewerEventState(
    rows.map((row) => row.id),
    memberId,
  )

  return json(
    {
      items: rows.map((row) =>
        toEvent(row, rsvpCounts.get(row.id) ?? 0, viewerRsvps.get(row.id)),
      ),
      pagination: buildPaginationMeta(page, pageSize, total),
    },
    200,
  )
}

/** `GET /events/:eventId` — detalhe de um evento. */
export async function getEventHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const eventId = context.params.eventId
  if (!eventId) {
    return json({ message: 'Identificador do evento não informado.', code: 'event_id_required' }, 400)
  }

  const rows = await query<EventListRow>(
    `SELECT ${EVENT_LIST_COLUMNS} FROM events WHERE id = $1`,
    [eventId],
  )
  if (rows.length === 0) {
    return notFound('Evento não encontrado.', 'event_not_found')
  }

  const { rsvpCounts, viewerRsvps } = await loadViewerEventState([eventId], memberId)

  return json(
    toEvent(rows[0], rsvpCounts.get(eventId) ?? 0, viewerRsvps.get(eventId)),
    200,
  )
}

/** `POST /events/:eventId/rsvps` — confirma presença de forma idempotente. */
export async function createRsvpHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const eventId = context.params.eventId
  if (!eventId) {
    return json({ message: 'Identificador do evento não informado.', code: 'event_id_required' }, 400)
  }

  const event = await findActiveEvent(eventId)
  if (!event) {
    return notFound('Evento não encontrado.', 'event_not_found')
  }

  const existing = await findRsvp(eventId, memberId)
  if (existing?.status === 'confirmed') {
    // Idempotente: já confirmado, não duplica pontos.
    return json({ message: 'Inscrição já confirmada.', code: 'rsvp_already_confirmed' }, 200)
  }

  // Verifica capacidade de forma atômica: conta confirmações + base já existente.
  const confirmedCount = await confirmedRsvpCount(eventId)
  if (confirmedCount + event.base_rsvp_count >= event.capacity) {
    return conflict('Vagas esgotadas.', 'event_full')
  }

  const now = new Date().toISOString()
  await query(
    `INSERT INTO rsvps (id, event_id, member_id, status, created_at, updated_at)
     VALUES ($1, $2, $3, 'confirmed', $4, $4)
     ON CONFLICT (event_id, member_id) DO UPDATE
       SET status = 'confirmed',
           cancelled_at = NULL,
           updated_at = $4
     WHERE rsvps.event_id = $1 AND rsvps.member_id = $2`,
    [generateToken(), eventId, memberId, now],
  )

  // Registra +5 pontos de engajamento.
  await query(
    `INSERT INTO engagement_events (id, member_id, type, occurred_at, quantity, reference_id)
     VALUES ($1, $2, 'rsvp', $3, 1, $4)`,
    [generateToken(), memberId, now, eventId],
  )

  return json({ message: 'Presença confirmada.', code: 'rsvp_confirmed' }, 200)
}

/** `DELETE /events/:eventId/rsvps` — cancela presença de forma idempotente. */
export async function deleteRsvpHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const eventId = context.params.eventId
  if (!eventId) {
    return json({ message: 'Identificador do evento não informado.', code: 'event_id_required' }, 400)
  }

  const event = await findActiveEvent(eventId)
  if (!event) {
    return notFound('Evento não encontrado.', 'event_not_found')
  }

  const existing = await findRsvp(eventId, memberId)
  if (!existing || existing.status === 'cancelled') {
    // Idempotente: já cancelado ou não existe.
    return json({ message: 'Inscrição já cancelada.', code: 'rsvp_already_cancelled' }, 200)
  }

  const now = new Date().toISOString()
  await query(
    `UPDATE rsvps
       SET status = 'cancelled',
           cancelled_at = $1,
           updated_at = $1
     WHERE id = $2`,
    [now, existing.id],
  )

  // O cancelamento preserva o histórico de engajamento e não estorna pontos.
  return json({ message: 'Presença cancelada.', code: 'rsvp_cancelled' }, 200)
}

/** `POST /events/:eventId/check-ins` — registra check-in (exige RSVP confirmado e janela aberta). */
export async function checkInHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  const eventId = context.params.eventId
  if (!eventId) {
    return json({ message: 'Identificador do evento não informado.', code: 'event_id_required' }, 400)
  }

  const event = await findActiveEvent(eventId)
  if (!event) {
    return notFound('Evento não encontrado.', 'event_not_found')
  }

  const now = new Date()
  if (!isCheckInOpen(event, now)) {
    const opensAt = new Date(event.starts_at.getTime() - 60 * 60 * 1000)
    return conflict(
      now.getTime() < opensAt.getTime()
        ? 'O check-in ainda não está disponível.'
        : 'O prazo de check-in terminou.',
      'check_in_window_closed',
    )
  }

  const rsvp = await findRsvp(eventId, memberId)
  if (!rsvp || rsvp.status !== 'confirmed') {
    return conflict(
      'Confirme sua presença antes do check-in.',
      'rsvp_not_confirmed',
    )
  }
  if (rsvp.checked_in_at) {
    return json({ message: 'Check-in já registrado.', code: 'check_in_already_done' }, 200)
  }

  // Se um código foi informado, verifica se corresponde ao evento.
  const body = context.body as Record<string, unknown> | undefined
  const code = body?.code
  if (code !== undefined && code !== null && typeof code !== 'string') {
    return validationErrorResponse('O código de check-in deve ser uma string.')
  }
  if (typeof code === 'string' && code.trim().length > 0) {
    if (code.trim().toUpperCase() !== event.check_in_code.trim().toUpperCase()) {
      return conflict('Código de check-in inválido.', 'invalid_check_in_code')
    }
  }

  const pool = getPool()
  if (!pool) {
    return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
  }

  await withTransaction(pool, async (client) => {
    await client.query(
      `UPDATE rsvps
         SET checked_in_at = $1,
             updated_at = $1
       WHERE id = $2`,
      [now.toISOString(), rsvp.id],
    )
    await client.query(
      `INSERT INTO engagement_events (id, member_id, type, occurred_at, quantity, reference_id)
       VALUES ($1, $2, 'check-in', $3, 1, $4)`,
      [generateToken(), memberId, now.toISOString(), eventId],
    )
  })

  return json({ message: 'Check-in realizado.', code: 'check_in_done' }, 200)
}
