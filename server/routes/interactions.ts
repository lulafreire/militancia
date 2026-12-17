import { parseEnv } from '../lib/env.js'
import { json, validationErrorResponse } from '../lib/http.js'
import { generateToken } from '../lib/auth.js'
import { query } from '../lib/db.js'
import { requireOrganizer } from '../lib/authorization.js'
import { auditInputFrom, recordAudit } from '../lib/audit.js'
import { notify } from '../lib/notifications.js'
import type { RouteContext } from '../lib/types.js'

/**
 * F3 — interações do admin com militantes (ligações, encontros, reuniões).
 *
 * O histórico é uma ferramenta de **mobilização individualizada**: a organização
 * registra cada contato, o militante é notificado (gerador da F5, tipo
 * `interacao`) e o histórico fica na visão admin do perfil do militante.
 *
 * `admin_name` é gravado como snapshot (mesma decisão da migration 001): o
 * histórico sobrevive à remoção do admin que registrou.
 */

/** Tipos de interação aceitos pelo contrato (`InteractionType`). */
const INTERACTION_TYPES = ['ligacao', 'encontro', 'reuniao'] as const

/** Teto das anotações (o mesmo do `Post.content`). */
const MAX_NOTES = 1000

/** Linha da tabela `member_interactions`. */
interface InteractionRow {
  id: string
  admin_id: string | null
  admin_name: string
  member_id: string
  type: string
  notes: string | null
  occurred_at: Date
  created_at: Date
}

/** Serializa a interação no formato do contrato (`MemberInteraction`). */
function toInteraction(row: InteractionRow) {
  return {
    id: row.id,
    ...(row.admin_id ? { adminId: row.admin_id } : {}),
    adminName: row.admin_name,
    memberId: row.member_id,
    type: row.type as (typeof INTERACTION_TYPES)[number],
    ...(row.notes ? { notes: row.notes } : {}),
    occurredAt: row.occurred_at.toISOString(),
  }
}

/** Verifica que o militante alvo existe e não foi removido. */
async function memberExiste(memberId: string): Promise<boolean> {
  const rows = await query<{ id: string }>(
    `SELECT id FROM members WHERE id = $1 AND deleted_at IS NULL`,
    [memberId],
  )
  return rows.length > 0
}

/**
 * `POST /members/:memberId/interactions` — registra uma interação (organização/admin).
 */
export async function createMemberInteractionHandler(
  context: RouteContext,
): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireOrganizer(context)
  if (!auth.ok) return auth.response

  const memberId = context.params.memberId
  if (!memberId) {
    return validationErrorResponse('Identificador do militante não informado.')
  }
  if (!(await memberExiste(memberId))) {
    return json({ message: 'Membro não encontrado.', code: 'member_not_found' }, 404)
  }

  const body = (context.body ?? {}) as Record<string, unknown>
  const type = typeof body.type === 'string' ? body.type.trim() : ''
  if (!INTERACTION_TYPES.includes(type as (typeof INTERACTION_TYPES)[number])) {
    return validationErrorResponse(
      `Tipo de interação inválido. Use ${INTERACTION_TYPES.map((item) => `\`${item}\``).join(', ')}.`,
    )
  }

  let notes: string | undefined
  if (body.notes !== undefined && body.notes !== null && body.notes !== '') {
    if (typeof body.notes !== 'string') {
      return validationErrorResponse('As anotações devem ser um texto.')
    }
    notes = body.notes.trim()
    if (notes.length > MAX_NOTES) {
      return validationErrorResponse(`As anotações devem ter no máximo ${MAX_NOTES} caracteres.`)
    }
  }

  let occurredAt = new Date().toISOString()
  if (body.occurredAt !== undefined && body.occurredAt !== null && body.occurredAt !== '') {
    if (typeof body.occurredAt !== 'string' || Number.isNaN(Date.parse(body.occurredAt))) {
      return validationErrorResponse('A data da interação deve ser uma data válida.')
    }
    occurredAt = new Date(body.occurredAt).toISOString()
  }

  const id = generateToken()
  await query(
    `INSERT INTO member_interactions (id, admin_id, admin_name, member_id, type, notes, occurred_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, auth.actor.id, auth.actor.name, memberId, type, notes ?? null, occurredAt],
  )

  await recordAudit(
    auditInputFrom(context, auth.actor, {
      action: 'member.interaction.create',
      targetType: 'member',
      targetId: memberId,
      details: type,
    }),
  )

  // F5 — o militante é notificado da interação (never-fail; não afeta o registro).
  await notify(memberId, {
    type: 'interacao',
    payload: {
      adminName: auth.actor.name,
      tipo: type,
      ...(notes ? { trecho: notes.slice(0, 80) } : {}),
    },
    url: '/perfil',
  })

  const rows = await query<InteractionRow>(
    `SELECT id, admin_id, admin_name, member_id, type, notes, occurred_at, created_at
       FROM member_interactions
      WHERE id = $1`,
    [id],
  )
  return json(toInteraction(rows[0]), 201)
}

/**
 * `GET /members/:memberId/interactions` — histórico da mobilização (organização/admin).
 */
export async function listMemberInteractionsHandler(
  context: RouteContext,
): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const auth = await requireOrganizer(context)
  if (!auth.ok) return auth.response

  const memberId = context.params.memberId
  if (!memberId) {
    return validationErrorResponse('Identificador do militante não informado.')
  }
  if (!(await memberExiste(memberId))) {
    return json({ message: 'Membro não encontrado.', code: 'member_not_found' }, 404)
  }

  const rows = await query<InteractionRow>(
    `SELECT id, admin_id, admin_name, member_id, type, notes, occurred_at, created_at
       FROM member_interactions
      WHERE member_id = $1
      ORDER BY occurred_at DESC, created_at DESC`,
    [memberId],
  )
  return json(rows.map(toInteraction), 200)
}
