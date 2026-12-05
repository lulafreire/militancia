import { parseEnv } from '../lib/env.js'
import { json, validationErrorResponse } from '../lib/http.js'
import { validateAccessToken } from '../lib/auth.js'
import type { RouteContext } from '../lib/types.js'
import { query, withTransaction, getPool } from '../lib/db.js'
import { generateToken } from '../lib/auth.js'

/** Linha de evento do banco. */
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
