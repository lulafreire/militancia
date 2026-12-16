import { parseEnv } from '../lib/env.js'
import { json, validationErrorResponse } from '../lib/http.js'
import { validateAccessToken } from '../lib/auth.js'
import type { RouteContext } from '../lib/types.js'
import { query, withTransaction, getPool } from '../lib/db.js'
import { generateToken } from '../lib/auth.js'
import { buildPaginationMeta, parsePagination } from '../lib/pagination.js'
import { requireOrganizer } from '../lib/authorization.js'
import { auditInputFrom, recordAudit } from '../lib/audit.js'
import { recordEngagementEvent } from '../lib/engagement.js'
import { rsvpConfirmationEmail, sendEmail } from '../lib/email.js'
import { notificarMilitantesSobreEvento } from '../lib/eventNotifications.js'
import { INTEREST_AREAS } from '../lib/interestAreas.js'
import type { InterestArea } from '../lib/interestAreas.js'

/** Tamanho de página padrão da lista de eventos (o mesmo do front). */
const EVENTS_DEFAULT_PAGE_SIZE = 12

/** Teto do tamanho de página da lista de eventos (o mesmo do front). */
const EVENTS_MAX_PAGE_SIZE = 100

/** Projeção completa do evento, usada na listagem e no detalhe. */
export interface EventListRow {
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
  area_slug: string | null
}

/** Linha de evento do banco (projeção mínima, para RSVP e check-in). */
interface EventRow {
  id: string
  title: string
  starts_at: Date
  ends_at: Date | null
  timezone: string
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

/** Erro 404 padronizado. */
function notFoundEvent(): Response {
  return json({ message: 'Evento não encontrado.', code: 'event_not_found' }, 404)
}

/** Categorias de evento aceitas pelo contrato (`EventCategory`). */
const EVENT_CATEGORIES = ['assembleia', 'panfletagem', 'formacao', 'ato', 'outro'] as const

/** Frequências de recorrência aceitas pelo contrato (`EventRecurrence`). */
const RECURRENCE_FREQUENCIES = ['weekly', 'biweekly', 'monthly'] as const

/** Evento validado, pronto para ser gravado. */
interface EventInputData {
  title: string
  description: string
  address: string
  city: string
  state: string
  lat: number
  lng: number
  startsAt: string
  endsAt?: string
  capacity: number
  category: (typeof EVENT_CATEGORIES)[number]
  timezone: string
  imageUrl?: string
  recurrence?: { frequency: (typeof RECURRENCE_FREQUENCIES)[number]; until?: string }
  /** F2 — área temática do evento (opcional; dispara notificações na criação). */
  area?: string
}

/**
 * Valida o corpo de criação/edição de evento (`EventInput` do contrato).
 *
 * Devolve `{ ok: false, message }` com a mensagem de erro quando o corpo não
 * bate com o contrato — a rota responde `400` com essa mensagem.
 */
function parseEventInput(body: unknown): { ok: true; input: EventInputData } | { ok: false; message: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Corpo da requisição inválido.' }
  }

  const raw = body as Record<string, unknown>

  const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

  const title = text(raw.title)
  if (title.length < 3) {
    return { ok: false, message: 'O título deve ter pelo menos 3 caracteres.' }
  }

  const description = text(raw.description)
  if (description.length < 10) {
    return { ok: false, message: 'A descrição deve ter pelo menos 10 caracteres.' }
  }

  const address = text(raw.address)
  if (address.length < 3) {
    return { ok: false, message: 'O endereço deve ter pelo menos 3 caracteres.' }
  }

  const city = text(raw.city)
  if (city.length < 2) {
    return { ok: false, message: 'A cidade deve ter pelo menos 2 caracteres.' }
  }

  const state = text(raw.state).toUpperCase()
  if (!/^[A-Z]{2}$/.test(state)) {
    return { ok: false, message: 'O estado deve ter 2 letras (ex.: SP).' }
  }

  const lat = raw.lat
  if (typeof lat !== 'number' || Number.isNaN(lat) || lat < -90 || lat > 90) {
    return { ok: false, message: 'A latitude deve estar entre -90 e 90.' }
  }

  const lng = raw.lng
  if (typeof lng !== 'number' || Number.isNaN(lng) || lng < -180 || lng > 180) {
    return { ok: false, message: 'A longitude deve estar entre -180 e 180.' }
  }

  const startsAt = text(raw.startsAt)
  const startsAtMs = Date.parse(startsAt)
  if (!startsAt || Number.isNaN(startsAtMs)) {
    return { ok: false, message: 'A data de início deve ser uma data válida.' }
  }

  let endsAt: string | undefined
  if (raw.endsAt !== undefined && raw.endsAt !== null && raw.endsAt !== '') {
    const value = text(raw.endsAt)
    const endsAtMs = Date.parse(value)
    if (Number.isNaN(endsAtMs)) {
      return { ok: false, message: 'A data de encerramento deve ser uma data válida.' }
    }
    if (endsAtMs < startsAtMs) {
      return { ok: false, message: 'O encerramento deve ser posterior ao início.' }
    }
    endsAt = value
  }

  const capacity = raw.capacity
  if (typeof capacity !== 'number' || !Number.isInteger(capacity) || capacity < 1) {
    return { ok: false, message: 'A capacidade deve ser um número inteiro maior que zero.' }
  }

  const category = text(raw.category) as (typeof EVENT_CATEGORIES)[number]
  if (!EVENT_CATEGORIES.includes(category)) {
    return {
      ok: false,
      message: `Categoria inválida. Use ${EVENT_CATEGORIES.map((item) => `\`${item}\``).join(', ')}.`,
    }
  }

  // F2 — área temática (opcional; `null`/`''` = sem área).
  let area: string | undefined
  if (raw.area !== undefined && raw.area !== null && raw.area !== '') {
    if (typeof raw.area !== 'string' || !INTEREST_AREAS.includes(raw.area as InterestArea)) {
      return {
        ok: false,
        message: `Área inválida. Use ${INTEREST_AREAS.map((item) => `\`${item}\``).join(', ')}.`,
      }
    }
    area = raw.area
  }

  const timezone = text(raw.timezone)
  if (timezone.length === 0) {
    return { ok: false, message: 'O fuso horário é obrigatório.' }
  }

  let imageUrl: string | undefined
  if (raw.imageUrl !== undefined && raw.imageUrl !== null && raw.imageUrl !== '') {
    if (typeof raw.imageUrl !== 'string') {
      return { ok: false, message: 'A URL da imagem deve ser uma string.' }
    }
    imageUrl = raw.imageUrl.trim()
  }

  let recurrence: EventInputData['recurrence']
  if (raw.recurrence !== undefined && raw.recurrence !== null) {
    const value = raw.recurrence
    if (typeof value !== 'object') {
      return { ok: false, message: 'A recorrência deve ser um objeto.' }
    }
    const recurrenceRaw = value as Record<string, unknown>
    const frequency = text(recurrenceRaw.frequency) as (typeof RECURRENCE_FREQUENCIES)[number]
    if (!RECURRENCE_FREQUENCIES.includes(frequency)) {
      return {
        ok: false,
        message: `Frequência inválida. Use ${RECURRENCE_FREQUENCIES.map((item) => `\`${item}\``).join(', ')}.`,
      }
    }
    recurrence = { frequency }
    if (recurrenceRaw.until !== undefined && recurrenceRaw.until !== null && recurrenceRaw.until !== '') {
      const until = text(recurrenceRaw.until)
      if (Number.isNaN(Date.parse(until))) {
        return { ok: false, message: 'O fim da recorrência deve ser uma data válida.' }
      }
      recurrence.until = until
    }
  }

  return {
    ok: true,
    input: {
      title,
      description,
      address,
      city,
      state,
      lat,
      lng,
      startsAt,
      ...(endsAt ? { endsAt } : {}),
      capacity,
      category,
      timezone,
      ...(imageUrl ? { imageUrl } : {}),
      ...(recurrence ? { recurrence } : {}),
      ...(area ? { area } : {}),
    },
  }
}

/** Gera o token público de compartilhamento do evento (único no banco). */
function generatePublicToken(): string {
  return `pub-${generateToken().slice(0, 32)}`
}

/** Gera o código curto de check-in exibido no QR code (único no banco). */
function generateCheckInCode(): string {
  return `CHK${generateToken().slice(0, 8).toUpperCase()}`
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
 * Busca um evento pelo ID, garantindo que exista e não esteja cancelado.
 */
async function findActiveEvent(eventId: string): Promise<EventRow | null> {
  const rows = await query<EventRow>(
    `SELECT id, title, starts_at, ends_at, timezone, capacity, base_rsvp_count, status, check_in_code
       FROM events
      WHERE id = $1
        AND status = 'scheduled'`,
    [eventId],
  )
  return rows[0] ?? null
}

/**
 * C2.2 — envia o e-mail de confirmação de presença para o titular.
 *
 * Chamar **depois do commit** da transação (nunca dentro do lock) e apenas em
 * confirmação nova: a lib nunca lança e, sem chave do Resend, é no-op.
 */
async function enviarEmailDeConfirmacao(memberId: string, event: EventRow, eventId: string): Promise<void> {
  const destinataria = await query<{ email: string; name: string }>(
    `SELECT email, name
       FROM members
      WHERE id = $1
        AND deleted_at IS NULL`,
    [memberId],
  )
  if (destinataria[0]) {
    await sendEmail(
      rsvpConfirmationEmail({
        to: destinataria[0].email,
        recipientName: destinataria[0].name,
        eventTitle: event.title,
        startsAt: event.starts_at,
        timezone: event.timezone,
        eventId,
      }),
    )
  }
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

/** Colunas completas do evento, usadas na listagem, no detalhe e na exportação LGPD. */
export const EVENT_LIST_COLUMNS = `id, title, description, address, city, state, lat, lng,
       starts_at, ends_at, created_at, updated_at, capacity, base_rsvp_count,
       public_token, check_in_code, organizer_id, category, image_url, timezone,
       recurrence, status, area_slug`

/**
 * Escapa os curingas do SQL (`%`, `_` e `\`) dentro de um termo de busca.
 */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`)
}

/**
 * Conta os RSVPs de uma lista de eventos (parcelas de membros confirmados e de
 * inscrições públicas).
 *
 * O `rsvpCount` do contrato soma três parcelas: a base herdada da demonstração
 * (`base_rsvp_count` — somada pelo chamador), os RSVP **confirmados** de membros
 * e os RSVP **públicos** (link sem conta) — as mesmas três que o mock soma em
 * `rsvpCountFor`.
 *
 * Exportada porque `GET /public/events/:publicToken` (sprint B7.5) monta o
 * evento sem observador autenticado e só precisa das contagens.
 */
export async function loadEventRsvpCounts(eventIds: string[]): Promise<Map<string, number>> {
  const rsvpCounts = new Map<string, number>()

  if (eventIds.length === 0) return rsvpCounts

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

  return rsvpCounts
}

/**
 * Carrega os dados dependentes do observador (RSVP e check-in) de uma lista de eventos.
 *
 * `hasRsvp` e `checkedIn` são por usuário: vêm do RSVP do membro que está olhando.
 * As contagens são agregadas em uma consulta só, para não repetir a contagem por
 * evento.
 *
 * Exportada porque `GET /members/me/export` (sprint B7.4) remonta os eventos
 * organizados pelo titular com a mesma contagem da listagem.
 */
export async function loadViewerEventState(
  eventIds: string[],
  memberId: string,
): Promise<{
  rsvpCounts: Map<string, number>
  waitlistCounts: Map<string, number>
  viewerRsvps: Map<string, { confirmed: boolean; checkedIn: boolean; waiting: boolean }>
}> {
  const rsvpCounts = await loadEventRsvpCounts(eventIds)
  const waitlistCounts = await loadEventWaitlistCounts(eventIds)
  const viewerRsvps = new Map<string, { confirmed: boolean; checkedIn: boolean; waiting: boolean }>()

  if (eventIds.length === 0) return { rsvpCounts, waitlistCounts, viewerRsvps }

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
      waiting: row.status === 'waiting',
    })
  }

  return { rsvpCounts, waitlistCounts, viewerRsvps }
}

/**
 * Conta membros na fila de espera por evento (C2.3).
 *
 * Exportada porque a página pública (sem observador) e a exportação LGPD também
 * montam o `Event`, que exige `waitlistCount`.
 */
export async function loadEventWaitlistCounts(eventIds: string[]): Promise<Map<string, number>> {
  if (eventIds.length === 0) return new Map()
  const rows = await query<{ event_id: string; count: string }>(
    `SELECT event_id, COUNT(*)::text AS count
       FROM rsvps
      WHERE event_id = ANY($1)
        AND status = 'waiting'
      GROUP BY event_id`,
    [eventIds],
  )
  return new Map(rows.map((row) => [row.event_id, Number(row.count)]))
}

/**
 * Monta o evento no formato do contrato (`Event`), já com a contagem de inscritos e
 * o estado do observador.
 *
 * Exportada porque `GET /members/me/export` (sprint B7.4) usa o mesmo formato.
 */
export function toEvent(
  row: EventListRow,
  rsvpCount: number,
  viewer: { confirmed: boolean; checkedIn: boolean; waiting: boolean } | undefined,
  waitlistCount = 0,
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
    waitlistCount,
    publicToken: row.public_token,
    checkedIn: viewer?.checkedIn ?? false,
    hasRsvp: viewer?.confirmed ?? false,
    hasWaitlist: viewer?.waiting ?? false,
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
    ...(row.area_slug ? { area: row.area_slug } : {}),
    status: row.status as 'scheduled' | 'cancelled',
    checkInCode: row.check_in_code,
  }
}

/**
 * Responde com o `Event` atualizado — formato que o contrato exige para `GET`,
 * `POST|DELETE /events/:id/rsvps` e `POST /events/:id/check-ins` ("Evento
 * atualizado.") e que o front valida com `eventSchema.parse`.
 *
 * O evento é relido da gravação para que `rsvpCount`, `hasRsvp` e `checkedIn`
 * reflitam a mutação recém-executada (o mock devolve o mesmo `Event`).
 */
async function eventUpdatedResponse(
  eventId: string,
  memberId: string,
  status = 200,
): Promise<Response> {
  const rows = await query<EventListRow>(
    `SELECT ${EVENT_LIST_COLUMNS} FROM events WHERE id = $1`,
    [eventId],
  )
  if (rows.length === 0) {
    return notFound('Evento não encontrado.', 'event_not_found')
  }
  const { rsvpCounts, waitlistCounts, viewerRsvps } = await loadViewerEventState([eventId], memberId)
  return json(
    toEvent(
      rows[0],
      rsvpCounts.get(eventId) ?? 0,
      viewerRsvps.get(eventId),
      waitlistCounts.get(eventId) ?? 0,
    ),
    status,
  )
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

  const { rsvpCounts, waitlistCounts, viewerRsvps } = await loadViewerEventState(
    rows.map((row) => row.id),
    memberId,
  )

  return json(
    {
      items: rows.map((row) =>
        toEvent(
          row,
          rsvpCounts.get(row.id) ?? 0,
          viewerRsvps.get(row.id),
          waitlistCounts.get(row.id) ?? 0,
        ),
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

  return eventUpdatedResponse(eventId, memberId)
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
    // Idempotente: já confirmado, não duplica pontos — e o contrato segue
    // devolvendo o `Event` atualizado, como na primeira confirmação.
    return eventUpdatedResponse(eventId, memberId)
  }

  const pool = getPool()
  if (!pool) return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)

  const now = new Date().toISOString()

  // C2.1 — Capacidade atômica (o mesmo padrão do fluxo público, B7.5): a
  // checagem de capacidade e a confirmação acontecem na MESMA transação, após
  // `SELECT ... FOR UPDATE` na linha do evento. Confirmações concorrentes são
  // serializadas pelo lock da linha — o overbooking fica impossível.
  const resultado = await withTransaction(pool, async (client) => {
    // Revalidação autoritativa dentro do lock: o evento pode ter sido
    // cancelado entre a checagem inicial e aqui.
    const eventos = await client.query<{
      capacity: number
      base_rsvp_count: number
    }>(
      `SELECT capacity, base_rsvp_count
         FROM events
        WHERE id = $1
          AND status = 'scheduled'
        FOR UPDATE`,
      [eventId],
    )
    if (eventos.rows.length === 0) return null

    const contagem = await client.query<{ count: string }>(
      `SELECT (
                SELECT COUNT(*) FROM rsvps
                 WHERE event_id = $1
                   AND status = 'confirmed'
              ) + (
                SELECT COUNT(*) FROM public_rsvps
                 WHERE event_id = $1
                   AND deleted_at IS NULL
              ) AS count`,
      [eventId],
    )
    if (Number(contagem.rows[0]?.count ?? 0) + eventos.rows[0].base_rsvp_count >= eventos.rows[0].capacity) {
      // C2.3: lotado → fila de espera (FIFO), sem pontos — a promoção é que
      // confirma a presença e pontua. A resposta segue sendo o `Event`.
      await client.query(
        `INSERT INTO rsvps (id, event_id, member_id, status, created_at, updated_at)
         VALUES ($1, $2, $3, 'waiting', $4, $4)
         ON CONFLICT (event_id, member_id) DO UPDATE
           SET status = 'waiting',
               cancelled_at = NULL,
               updated_at = $4
         WHERE rsvps.event_id = $1 AND rsvps.member_id = $2`,
        [generateToken(), eventId, memberId, now],
      )
      return { lotado: true }
    }

    await client.query(
      `INSERT INTO rsvps (id, event_id, member_id, status, created_at, updated_at)
       VALUES ($1, $2, $3, 'confirmed', $4, $4)
       ON CONFLICT (event_id, member_id) DO UPDATE
         SET status = 'confirmed',
             cancelled_at = NULL,
             updated_at = $4
       WHERE rsvps.event_id = $1 AND rsvps.member_id = $2`,
      [generateToken(), eventId, memberId, now],
    )

    // Registra +5 pontos de engajamento (mesma transação — total materializado).
    await recordEngagementEvent(
      { memberId, type: 'rsvp', referenceId: eventId, occurredAt: now },
      client,
    )
    return { lotado: false }
  })

  if (resultado === null) {
    return notFound('Evento não encontrado.', 'event_not_found')
  }

  // Os dois desfechos (confirmado ou na fila) respondem o `Event` atualizado —
  // o front distingue por `hasWaitlist` (contrato C2.3). O e-mail de
  // confirmação (C2.2) só sai na confirmação de verdade (abaixo, `!lotado`).
  if (!resultado.lotado) {
    await enviarEmailDeConfirmacao(memberId, event, eventId)
  }

  return eventUpdatedResponse(eventId, memberId)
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
    // Idempotente: já cancelado ou não existe — devolve o `Event`, como o contrato.
    return eventUpdatedResponse(eventId, memberId)
  }

  const pool = getPool()
  if (!pool) return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)

  const now = new Date().toISOString()

  const resultado = await withTransaction(pool, async (client) => {
    // C2.3 — lock do evento: serializa com confirmações concorrentes. A
    // promoção abaixo repõe a vaga que está sendo liberada, sem corrida.
    await client.query(
      `SELECT id FROM events WHERE id = $1 AND status = 'scheduled' FOR UPDATE`,
      [eventId],
    )

    await client.query(
      `UPDATE rsvps
         SET status = 'cancelled',
             cancelled_at = $1,
             updated_at = $1
       WHERE id = $2`,
      [now, existing.id],
    )

    if (existing.status === 'confirmed') {
      // Quem cancelou tinha vaga confirmada → promove o primeiro da fila (FIFO)
      // na mesma transação; o +5 de engajamento nasce na promoção.
      const promovidos = await client.query<{ member_id: string }>(
        `UPDATE rsvps
            SET status = 'confirmed',
                updated_at = $1
          WHERE id = (
            SELECT id
              FROM rsvps
             WHERE event_id = $2
               AND status = 'waiting'
             ORDER BY created_at ASC, id ASC
             LIMIT 1
          )
          RETURNING member_id`,
        [now, eventId],
      )
      const alvo = promovidos.rows[0]
      if (alvo) {
        await recordEngagementEvent(
          { memberId: alvo.member_id, type: 'rsvp', referenceId: eventId, occurredAt: now },
          client,
        )
        return { promovidoId: alvo.member_id }
      }
    }
    return { promovidoId: null }
  })

  // C2.2/C2.3: o promovido recebe o e-mail de confirmação (vaga abriu para
  // ele) — depois do commit e sem quebrar a resposta.
  if (resultado.promovidoId) {
    await enviarEmailDeConfirmacao(resultado.promovidoId, event, eventId)
  }

  // O cancelamento preserva o histórico de engajamento e não estorna pontos.
  return eventUpdatedResponse(eventId, memberId)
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
    // Idempotente: já registrado — devolve o `Event`, como o contrato.
    return eventUpdatedResponse(eventId, memberId)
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
    await recordEngagementEvent(
      {
        memberId,
        type: 'check-in',
        referenceId: eventId,
        occurredAt: now.toISOString(),
      },
      client,
    )
  })

  return eventUpdatedResponse(eventId, memberId)
}

// ---------------------------------------------------------------------------
// Gestão de eventos (organização/admin) — sprint B7.3
// ---------------------------------------------------------------------------

/**
 * `POST /events` — cria um evento (organização/admin).
 *
 * O evento nasce `scheduled`, sem inscritos, com o token público de
 * compartilhamento e o código de check-in gerados pelo servidor. A criação fica
 * registrada na trilha de auditoria, na mesma transação da gravação.
 */
export async function createEventHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireOrganizer(context)
  if (!auth.ok) return auth.response

  const parsed = parseEventInput(context.body)
  if (!parsed.ok) {
    return validationErrorResponse(parsed.message)
  }
  const input = parsed.input

  const pool = getPool()
  if (!pool) {
    return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
  }

  const id = generateToken()
  const publicToken = generatePublicToken()
  const checkInCode = generateCheckInCode()
  const now = new Date().toISOString()

  await withTransaction(pool, async (client) => {
    await client.query(
      `INSERT INTO events (
         id, title, description, address, city, state, lat, lng,
         starts_at, ends_at, capacity, base_rsvp_count, public_token, check_in_code,
         organizer_id, category, image_url, timezone, recurrence, status,
         area_slug, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8,
         $9, $10, $11, 0, $12, $13,
         $14, $15, $16, $17, $18, 'scheduled',
         $19, $20, $20
       )`,
      [
        id,
        input.title,
        input.description,
        input.address,
        input.city,
        input.state,
        input.lat,
        input.lng,
        input.startsAt,
        input.endsAt ?? null,
        input.capacity,
        publicToken,
        checkInCode,
        auth.actor.id,
        input.category,
        input.imageUrl ?? null,
        input.timezone,
        input.recurrence ? JSON.stringify(input.recurrence) : null,
        input.area ?? null,
        now,
      ],
    )

    await recordAudit(
      auditInputFrom(context, auth.actor, {
        action: 'event.create',
        targetType: 'event',
        targetId: id,
        details: input.title,
      }),
      client,
    )
  })

  // A resposta é relida da gravação pelo mesmo caminho dos outros mutantes
  // (`Event` completo do contrato — incluindo `waitlistCount`/`hasWaitlist`).
  const resposta = await eventUpdatedResponse(id, auth.actor.id, 201)

  // F2 — notifica interessados na área e militantes num raio de 200 km
  // (depois da transação; never-fail — não afeta a criação do evento).
  await notificarMilitantesSobreEvento({
    eventId: id,
    title: input.title,
    city: input.city,
    startsAt: input.startsAt,
    areaSlug: input.area ?? null,
    lat: input.lat,
    lng: input.lng,
    organizerId: auth.actor.id,
  })

  return resposta
}

/**
 * `PUT /events/:eventId` — atualiza um evento (organização/admin).
 *
 * A edição é registrada na trilha de auditoria, na mesma transação da alteração.
 */
export async function updateEventHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireOrganizer(context)
  if (!auth.ok) return auth.response

  const eventId = context.params.eventId
  if (!eventId) {
    return validationErrorResponse('Identificador do evento não informado.')
  }

  const parsed = parseEventInput(context.body)
  if (!parsed.ok) {
    return validationErrorResponse(parsed.message)
  }
  const input = parsed.input

  const existing = await query<EventListRow>(
    `SELECT ${EVENT_LIST_COLUMNS} FROM events WHERE id = $1`,
    [eventId],
  )
  if (existing.length === 0) {
    return notFoundEvent()
  }

  const pool = getPool()
  if (!pool) {
    return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
  }

  await withTransaction(pool, async (client) => {
    await client.query(
      `UPDATE events
          SET title = $1,
              description = $2,
              address = $3,
              city = $4,
              state = $5,
              lat = $6,
              lng = $7,
              starts_at = $8,
              ends_at = $9,
              capacity = $10,
              category = $11,
              timezone = $12,
              image_url = $13,
              recurrence = $14,
              area_slug = $15,
              updated_at = $16
        WHERE id = $17`,
      [
        input.title,
        input.description,
        input.address,
        input.city,
        input.state,
        input.lat,
        input.lng,
        input.startsAt,
        input.endsAt ?? null,
        input.capacity,
        input.category,
        input.timezone,
        input.imageUrl ?? null,
        input.recurrence ? JSON.stringify(input.recurrence) : null,
        input.area ?? null,
        new Date().toISOString(),
        eventId,
      ],
    )

    await recordAudit(
      auditInputFrom(context, auth.actor, {
        action: 'event.update',
        targetType: 'event',
        targetId: eventId,
        details: input.title,
      }),
      client,
    )
  })

  const updated = await query<EventListRow>(
    `SELECT ${EVENT_LIST_COLUMNS} FROM events WHERE id = $1`,
    [eventId],
  )
  if (updated.length === 0) {
    return notFoundEvent()
  }

  const { rsvpCounts, waitlistCounts, viewerRsvps } = await loadViewerEventState([eventId], auth.actor.id)

  return json(
    toEvent(
      updated[0],
      rsvpCounts.get(eventId) ?? 0,
      viewerRsvps.get(eventId),
      waitlistCounts.get(eventId) ?? 0,
    ),
    200,
  )
}

/**
 * `POST /events/:eventId/cancellation` — cancela um evento (organização/admin).
 *
 * O cancelamento é irreversível para os participantes e fica registrado na
 * auditoria, como o contrato descreve.
 */
export async function cancelEventHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireOrganizer(context)
  if (!auth.ok) return auth.response

  const eventId = context.params.eventId
  if (!eventId) {
    return validationErrorResponse('Identificador do evento não informado.')
  }

  const existing = await query<EventListRow>(
    `SELECT ${EVENT_LIST_COLUMNS} FROM events WHERE id = $1`,
    [eventId],
  )
  if (existing.length === 0) {
    return notFoundEvent()
  }

  const pool = getPool()
  if (!pool) {
    return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
  }

  await withTransaction(pool, async (client) => {
    await client.query(
      `UPDATE events
          SET status = 'cancelled',
              updated_at = $1
        WHERE id = $2`,
      [new Date().toISOString(), eventId],
    )

    await recordAudit(
      auditInputFrom(context, auth.actor, {
        action: 'event.cancel',
        targetType: 'event',
        targetId: eventId,
        details: existing[0].title,
      }),
      client,
    )
  })

  const updated = await query<EventListRow>(
    `SELECT ${EVENT_LIST_COLUMNS} FROM events WHERE id = $1`,
    [eventId],
  )
  if (updated.length === 0) {
    return notFoundEvent()
  }

  const { rsvpCounts, waitlistCounts, viewerRsvps } = await loadViewerEventState([eventId], auth.actor.id)

  return json(
    toEvent(
      updated[0],
      rsvpCounts.get(eventId) ?? 0,
      viewerRsvps.get(eventId),
      waitlistCounts.get(eventId) ?? 0,
    ),
    200,
  )
}

/**
 * `GET /events/:eventId/attendees` — lista os inscritos do evento (organização/admin).
 *
 * Junta as inscrições de membros (`rsvps`) e as inscrições públicas (link sem
 * conta), da mais recente para a mais antiga — a mesma ordem do mock.
 */
export async function listEventAttendeesHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireOrganizer(context)
  if (!auth.ok) return auth.response

  const eventId = context.params.eventId
  if (!eventId) {
    return validationErrorResponse('Identificador do evento não informado.')
  }

  const existing = await query<{ id: string }>(`SELECT id FROM events WHERE id = $1`, [eventId])
  if (existing.length === 0) {
    return notFoundEvent()
  }

  const memberRows = await query<{
    id: string
    status: string
    created_at: Date
    checked_in_at: Date | null
    name: string | null
    email: string | null
  }>(
    `SELECT r.id, r.status, r.created_at, r.checked_in_at, m.name, m.email
       FROM rsvps r
       LEFT JOIN members m ON m.id = r.member_id
      WHERE r.event_id = $1
        AND r.status <> 'waiting'
      ORDER BY r.created_at DESC`,
    [eventId],
  )

  const publicRows = await query<{
    id: string
    name: string
    email: string
    phone: string | null
    created_at: Date
  }>(
    `SELECT id, name, email, phone, created_at
       FROM public_rsvps
      WHERE event_id = $1
        AND deleted_at IS NULL
      ORDER BY created_at DESC`,
    [eventId],
  )

  const attendees = [
    ...memberRows.map((row) => ({
      id: row.id,
      // O titular removido continua na lista (anonimizado), como no mock.
      name: row.name ?? 'Militante',
      ...(row.email ? { email: row.email } : {}),
      source: 'member' as const,
      status: row.status === 'cancelled' ? ('cancelled' as const) : ('confirmed' as const),
      registeredAt: row.created_at.toISOString(),
      ...(row.checked_in_at ? { checkedInAt: row.checked_in_at.toISOString() } : {}),
    })),
    ...publicRows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      ...(row.phone ? { phone: row.phone } : {}),
      source: 'public' as const,
      status: 'confirmed' as const,
      registeredAt: row.created_at.toISOString(),
    })),
  ].sort((left, right) => right.registeredAt.localeCompare(left.registeredAt))

  return json(attendees, 200)
}
