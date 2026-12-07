import { parseEnv } from '../lib/env.js'
import { json, validationErrorResponse } from '../lib/http.js'
import type { RouteContext } from '../lib/types.js'
import { getPool, query, withTransaction } from '../lib/db.js'
import { generateToken } from '../lib/auth.js'
import { clientIp } from '../lib/audit.js'
import { rsvpConfirmationEmail, sendEmail } from '../lib/email.js'
import { EVENT_LIST_COLUMNS, loadEventRsvpCounts, loadEventWaitlistCounts, toEvent } from './events.js'
import type { EventListRow } from './events.js'

/**
 * Superfície pública da API (sprint B7.5) — a página de RSVP compartilhável
 * funciona **sem login**, então nenhuma rota deste módulo exige token.
 *
 * O comportamento espelha o mock (`getEventByPublicToken`/`addPublicRsvp`):
 * evento cancelado continua visível no GET (a página mostra o aviso), mas o
 * POST recusa novas inscrições.
 */

/** Versão vigente do termo de consentimento do RSVP público (a mesma do mock). */
const PUBLIC_RSVP_CONSENT_VERSION = '2026-11-01'

/** Janela fixa do rate limit do RSVP público (10 minutos). */
const PUBLIC_RSVP_WINDOW_MS = 10 * 60 * 1000

/** Tentativas de RSVP público admitidas por IP dentro da janela. */
const PUBLIC_RSVP_MAX_ATTEMPTS = 10

/**
 * Contador por IP em memória, com varredura periódica de janelas expiradas.
 *
 * Em serverless cada instância conta isoladamente — suficiente para conter
 * abuso pontual no formulário público; a limitação global (por conta/IP na
 * borda) é do WAF da Vercel.
 */
const publicRsvpAttempts = new Map<string, { windowStart: number; count: number }>()

/**
 * Consome uma tentativa de RSVP público para o IP e devolve se ela é permitida.
 *
 * A primeira tentativa de cada janela é sempre permitida; a partir da décima
 * (mesma IP) a rota responde `429`.
 */
export function allowPublicRsvpAttempt(ip: string, now = Date.now()): boolean {
  if (publicRsvpAttempts.size > 5_000) {
    for (const [key, entry] of publicRsvpAttempts) {
      if (now - entry.windowStart >= PUBLIC_RSVP_WINDOW_MS) publicRsvpAttempts.delete(key)
    }
  }

  const entry = publicRsvpAttempts.get(ip)
  if (!entry || now - entry.windowStart >= PUBLIC_RSVP_WINDOW_MS) {
    publicRsvpAttempts.set(ip, { windowStart: now, count: 1 })
    return true
  }
  if (entry.count >= PUBLIC_RSVP_MAX_ATTEMPTS) return false
  entry.count += 1
  return true
}

/** Zera o contador de rate limit (usado pelos testes). */
export function resetPublicRsvpRateLimit(): void {
  publicRsvpAttempts.clear()
}

/** Linha devolvida pelo `INSERT ... RETURNING` do RSVP público. */
interface PublicRsvpRow {
  id: string
  event_id: string
  name: string
  email: string
  phone: string | null
  consent_given_at: Date
  consent_version: string
  created_at: Date
}

/** Evento na projeção mínima travada dentro da transação do RSVP público. */
interface LockedEventRow {
  id: string
  title: string
  starts_at: Date
  timezone: string
  capacity: number
  base_rsvp_count: number
  status: string
}

/** Erro de negócio do RSVP público: aborta a transação e vira resposta HTTP. */
class PublicRsvpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'PublicRsvpError'
  }
}

/** Input validado do RSVP público (`PublicRsvpInput` do contrato). */
interface PublicRsvpInputData {
  name: string
  email: string
  phone?: string
}

/**
 * Valida o corpo do RSVP público e devolve `{ ok: false, message }` quando não
 * bate com o contrato (`name` ≥ 3, `email` válido, `consent` obrigatório).
 */
function parsePublicRsvpInput(
  body: unknown,
): { ok: true; input: PublicRsvpInputData } | { ok: false; message: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, message: 'Corpo da requisição inválido.' }
  }
  const raw = body as Record<string, unknown>

  const name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (name.length < 3) {
    return { ok: false, message: 'O nome deve ter pelo menos 3 caracteres.' }
  }

  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, message: 'E-mail inválido.' }
  }

  let phone: string | undefined
  if (raw.phone !== undefined && raw.phone !== null && raw.phone !== '') {
    if (typeof raw.phone !== 'string') {
      return { ok: false, message: 'O telefone deve ser uma string.' }
    }
    const trimmed = raw.phone.trim()
    if (trimmed.length > 0) phone = trimmed
  }

  if (raw.consent !== true) {
    return { ok: false, message: 'É necessário aceitar a política de privacidade (LGPD).' }
  }

  return { ok: true, input: { name, email, ...(phone ? { phone } : {}) } }
}

/**
 * `GET /public/events/:publicToken` — dados do evento para o link compartilhado.
 *
 * Sem observador autenticado: `hasRsvp` e `checkedIn` vêm `false` (como o mock
 * devolve para a página pública) e um evento cancelado é devolvido com
 * `status: 'cancelled'` — a própria página exibe o aviso.
 */
export async function getPublicEventHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const publicToken = context.params.publicToken
  const rows = publicToken
    ? await query<EventListRow>(`SELECT ${EVENT_LIST_COLUMNS} FROM events WHERE public_token = $1`, [
        publicToken,
      ])
    : []
  const event = rows[0]
  if (!event) {
    return json({ message: 'Evento não encontrado.', code: 'event_not_found' }, 404)
  }

  const counts = await loadEventRsvpCounts([event.id])
  const fila = await loadEventWaitlistCounts([event.id])
  return json(
    toEvent(event, counts.get(event.id) ?? 0, undefined, fila.get(event.id) ?? 0),
    200,
  )
}

/**
 * `POST /public/events/:publicToken/rsvps` — confirma presença sem login.
 *
 * Regras do contrato: consentimento LGPD explícito, e-mail único por evento,
 * rate limit por IP e **capacidade garantida de forma atômica** — a checagem
 * acontece dentro de uma transação após `SELECT ... FOR UPDATE` na linha do
 * evento, o que serializa confirmações concorrentes e impede *overbooking*
 * (o lock também torna a checagem de e-mail duplicado sem corrida).
 */
export async function createPublicRsvpHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const ip = clientIp(context) ?? 'unknown'
  if (!allowPublicRsvpAttempt(ip)) {
    return json(
      { message: 'Muitas tentativas. Tente novamente em alguns minutos.', code: 'too_many_requests' },
      429,
    )
  }

  const parsed = parsePublicRsvpInput(context.body)
  if (!parsed.ok) {
    return validationErrorResponse(parsed.message)
  }

  const pool = getPool()
  if (!pool) {
    return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
  }

  const publicToken = context.params.publicToken ?? ''
  const now = new Date().toISOString()
  const id = generateToken()

  let confirmado: { rsvp: PublicRsvpRow; evento: { title: string; starts_at: Date; timezone: string } } | undefined
  try {
    confirmado = await withTransaction(pool, async (client) => {
      const eventResult = await client.query<LockedEventRow>(
        `SELECT id, title, starts_at, timezone, capacity, base_rsvp_count, status
           FROM events
          WHERE public_token = $1
          FOR UPDATE`,
        [publicToken],
      )
      const event = eventResult.rows[0]
      if (!event) {
        throw new PublicRsvpError(404, 'event_not_found', 'Evento não encontrado.')
      }
      if (event.status === 'cancelled') {
        throw new PublicRsvpError(409, 'event_cancelled', 'Este evento foi cancelado.')
      }

      const countResult = await client.query<{ count: string }>(
        `SELECT (
                  SELECT COUNT(*) FROM rsvps
                   WHERE event_id = $1 AND status = 'confirmed'
                ) + (
                  SELECT COUNT(*) FROM public_rsvps
                   WHERE event_id = $1 AND deleted_at IS NULL
                ) + $2::int AS count`,
        [event.id, event.base_rsvp_count],
      )
      if (Number(countResult.rows[0]?.count ?? 0) >= event.capacity) {
        throw new PublicRsvpError(409, 'event_full', 'Vagas esgotadas.')
      }

      const duplicateResult = await client.query<{ id: string }>(
        `SELECT id
           FROM public_rsvps
          WHERE event_id = $1
            AND email = $2
            AND deleted_at IS NULL`,
        [event.id, parsed.input.email],
      )
      if (duplicateResult.rows.length > 0) {
        throw new PublicRsvpError(
          409,
          'public_rsvp_duplicate',
          'Este e-mail já está confirmado para este evento.',
        )
      }

      const inserted = await client.query<PublicRsvpRow>(
        `INSERT INTO public_rsvps
           (id, event_id, name, email, phone, consent_given_at, consent_version, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $6)
         RETURNING id, event_id, name, email, phone, consent_given_at, consent_version, created_at`,
        [
          id,
          event.id,
          parsed.input.name,
          parsed.input.email,
          parsed.input.phone ?? null,
          now,
          PUBLIC_RSVP_CONSENT_VERSION,
        ],
      )
      return {
        rsvp: inserted.rows[0],
        evento: { title: event.title, starts_at: event.starts_at, timezone: event.timezone },
      }
    })
  } catch (error) {
    if (error instanceof PublicRsvpError) {
      return json({ message: error.message, code: error.code }, error.status)
    }
    throw error
  }

  if (!confirmado) {
    return json({ message: 'Evento não encontrado.', code: 'event_not_found' }, 404)
  }

  const rsvp = confirmado.rsvp

  // C2.2: confirmação por e-mail — depois do commit e sem quebrar a resposta
  // (a lib de e-mail nunca lança; sem RESEND_API_KEY é no-op com aviso).
  await sendEmail(
    rsvpConfirmationEmail({
      to: rsvp.email,
      recipientName: rsvp.name,
      eventTitle: confirmado.evento.title,
      startsAt: confirmado.evento.starts_at,
      timezone: confirmado.evento.timezone,
      eventId: rsvp.event_id,
    }),
  )

  return json(
    {
      id: rsvp.id,
      eventId: rsvp.event_id,
      name: rsvp.name,
      email: rsvp.email,
      ...(rsvp.phone ? { phone: rsvp.phone } : {}),
      createdAt: rsvp.created_at.toISOString(),
      consentGivenAt: rsvp.consent_given_at.toISOString(),
      consentVersion: rsvp.consent_version,
    },
    201,
  )
}
