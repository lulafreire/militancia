import { parseEnv } from '../lib/env.js'
import { json, validationErrorResponse } from '../lib/http.js'
import { generateToken, validateAccessToken } from '../lib/auth.js'
import { query, withTransaction, getPool } from '../lib/db.js'
import { notify } from '../lib/notifications.js'
import { sendPushToMember } from '../lib/push.js'
import { auditInputFrom, recordAudit } from '../lib/audit.js'
import type { RouteContext } from '../lib/types.js'
import type { MemberRole } from '../../src/core/types/domain.js'

/**
 * F4 — chat assíncrono entre o militante e a secretaria.
 *
 * Cada militante tem **um** canal contínuo (`chat_threads`, UNIQUE em
 * `member_id`). A organização (admin/coordenador) vê todas as conversas na
 * caixa de entrada. Notificações via gerador da F5 (tipo `chat`):
 * - mensagem do militante → avisa a organização (exceto o próprio remetente);
 * - resposta da organização → avisa o militante da conversa.
 *
 * `sender_name`/`sender_role` são snapshots (mesma decisão da 001/008).
 */

/** Teto do conteúdo da mensagem (o mesmo do `Post.content`). */
const MAX_CONTENT = 1000

/** Linha de conversa do banco. */
interface ThreadRow {
  id: string
  member_id: string
  status: string
  created_at: Date
  updated_at: Date
  member_name?: string
  last_message?: string | null
  last_message_at?: Date | null
}

/** Linha de mensagem do banco. */
interface MessageRow {
  id: string
  thread_id: string
  sender_id: string | null
  sender_name: string
  sender_role: string
  content: string
  created_at: Date
}

/** Identifica o membro logado a partir do token de acesso. */
async function currentActor(context: RouteContext): Promise<{ id: string; name: string; role: MemberRole } | null> {
  const authHeader = context.request.headers.get('authorization') ?? ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!bearer) return null
  const memberId = validateAccessToken(bearer)
  if (!memberId) return null
  const rows = await query<{ id: string; name: string; role: string }>(
    `SELECT id, name, role FROM members WHERE id = $1 AND deleted_at IS NULL`,
    [memberId],
  )
  const row = rows[0]
  if (!row) return null
  return { id: row.id, name: row.name, role: row.role as MemberRole }
}

/** Papéis da organização (veem todas as conversas e respondem). */
const PAPEIS_ORGANIZACAO: MemberRole[] = ['admin', 'coordenador']

function isOrganizacao(role: MemberRole): boolean {
  return PAPEIS_ORGANIZACAO.includes(role)
}

/** Serializa a conversa no formato do contrato (`ChatThread`). */
function toThread(row: ThreadRow) {
  return {
    id: row.id,
    memberId: row.member_id,
    ...(row.member_name ? { memberName: row.member_name } : {}),
    status: row.status as 'open' | 'closed',
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    ...(row.last_message ? { lastMessage: row.last_message } : {}),
  }
}

/** Serializa a mensagem no formato do contrato (`ChatMessage`). */
function toMessage(row: MessageRow) {
  return {
    id: row.id,
    threadId: row.thread_id,
    ...(row.sender_id ? { senderId: row.sender_id } : {}),
    senderName: row.sender_name,
    senderRole: row.sender_role as MemberRole,
    content: row.content,
    createdAt: row.created_at.toISOString(),
  }
}

/**
 * `POST /chat/threads` — abre o canal do militante com a secretaria.
 *
 * Idempotente: se a conversa já existe (aberta), devolve a mesma com 200.
 */
export async function createChatThreadHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const actor = await currentActor(context)
  if (!actor) {
    return json({ message: 'Token de acesso não informado.', code: 'missing_access_token' }, 401)
  }
  if (isOrganizacao(actor.role)) {
    return validationErrorResponse(
      'A secretaria não abre conversa consigo mesma — use a caixa de entrada para responder.',
    )
  }

  const existente = await query<ThreadRow>(
    `SELECT id, member_id, status, created_at, updated_at
       FROM chat_threads
      WHERE member_id = $1`,
    [actor.id],
  )
  if (existente.length > 0) {
    return json(toThread(existente[0]), 200)
  }

  const id = generateToken()
  await query(
    `INSERT INTO chat_threads (id, member_id) VALUES ($1, $2)`,
    [id, actor.id],
  )

  await recordAudit(
    auditInputFrom(context, actor, {
      action: 'chat.thread.open',
      targetType: 'chat_thread',
      targetId: id,
      details: actor.name,
    }),
  )

  // F5 — a organização é notificada quando o chat é aberto (never-fail), com
  // push (entrega instantânea para quem tem a sessão aberta/fechada).
  const destinatarios = await query<{ id: string }>(
    `SELECT id FROM members
      WHERE deleted_at IS NULL
        AND role IN ('admin', 'coordenador')
        AND id <> $1`,
    [actor.id],
  )
  for (const row of destinatarios) {
    await notify(row.id, {
      type: 'chat',
      payload: { memberName: actor.name, evento: 'aberto' },
      url: '/chat',
    })
    await sendPushToMember(row.id, {
      title: 'Novo chat',
      body: `${actor.name} abriu um chat com a secretaria.`,
      url: '/chat',
      tag: 'chat',
    })
  }

  const rows = await query<ThreadRow>(
    `SELECT id, member_id, status, created_at, updated_at
       FROM chat_threads
      WHERE id = $1`,
    [id],
  )
  return json(toThread(rows[0]), 201)
}

/**
 * `GET /chat/threads` — militante vê a própria conversa; organização vê todas.
 */
export async function listChatThreadsHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const actor = await currentActor(context)
  if (!actor) {
    return json({ message: 'Token de acesso não informado.', code: 'missing_access_token' }, 401)
  }

  // Última mensagem por conversa (para a prévia da caixa de entrada).
  //
  // A ordenação usa uma subconsulta derivada: o Postgres NÃO aceita alias de
  // SELECT dentro de uma expressão no ORDER BY (`COALESCE(last_message_at, ...)`
  // falharia com "column does not exist" — reproduzido em produção).
  const filtros = isOrganizacao(actor.role)
    ? ``
    : `WHERE t.member_id = $1`
  const params = isOrganizacao(actor.role) ? [] : [actor.id]

  const rows = await query<ThreadRow>(
    `SELECT * FROM (
       SELECT t.id, t.member_id, t.status, t.created_at, t.updated_at,
              m.name AS member_name,
              (SELECT content FROM chat_messages c
                WHERE c.thread_id = t.id
                ORDER BY c.created_at DESC
                LIMIT 1) AS last_message,
              (SELECT created_at FROM chat_messages c
                WHERE c.thread_id = t.id
                ORDER BY c.created_at DESC
                LIMIT 1) AS last_message_at
         FROM chat_threads t
         JOIN members m ON m.id = t.member_id
         ${filtros}
     ) s
      ORDER BY COALESCE(s.last_message_at, s.updated_at) DESC`,
    params,
  )
  return json(rows.map(toThread), 200)
}

/** Carrega a conversa e confere o acesso (participante ou organização). */
async function loadThreadComAcesso(
  threadId: string,
  actor: { id: string; role: MemberRole },
): Promise<ThreadRow | null> {
  const rows = await query<ThreadRow>(
    `SELECT t.id, t.member_id, t.status, t.created_at, t.updated_at, m.name AS member_name
       FROM chat_threads t
       JOIN members m ON m.id = t.member_id
      WHERE t.id = $1`,
    [threadId],
  )
  const thread = rows[0]
  if (!thread) return null
  const ehParticipante = thread.member_id === actor.id
  if (!ehParticipante && !isOrganizacao(actor.role)) return null
  return thread
}

/**
 * `GET /chat/threads/:threadId/messages` — mensagens da conversa (mais antigas primeiro).
 */
export async function listChatMessagesHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const actor = await currentActor(context)
  if (!actor) {
    return json({ message: 'Token de acesso não informado.', code: 'missing_access_token' }, 401)
  }

  const threadId = context.params.threadId
  if (!threadId) {
    return validationErrorResponse('Identificador da conversa não informado.')
  }

  const thread = await loadThreadComAcesso(threadId, actor)
  if (!thread) {
    return json({ message: 'Conversa não encontrada.', code: 'thread_not_found' }, 404)
  }

  const rows = await query<MessageRow>(
    `SELECT id, thread_id, sender_id, sender_name, sender_role, content, created_at
       FROM chat_messages
      WHERE thread_id = $1
      ORDER BY created_at ASC`,
    [threadId],
  )
  return json(rows.map(toMessage), 200)
}

/**
 * `POST /chat/threads/:threadId/messages` — envia uma mensagem e notifica o outro lado.
 */
export async function createChatMessageHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const actor = await currentActor(context)
  if (!actor) {
    return json({ message: 'Token de acesso não informado.', code: 'missing_access_token' }, 401)
  }

  const threadId = context.params.threadId
  if (!threadId) {
    return validationErrorResponse('Identificador da conversa não informado.')
  }

  const thread = await loadThreadComAcesso(threadId, actor)
  if (!thread) {
    return json({ message: 'Conversa não encontrada.', code: 'thread_not_found' }, 404)
  }
  if (thread.status === 'closed' && !isOrganizacao(actor.role)) {
    return json({ message: 'Esta conversa está encerrada.', code: 'thread_closed' }, 409)
  }

  const body = (context.body ?? {}) as Record<string, unknown>
  const content = typeof body.content === 'string' ? body.content.trim() : ''
  if (content.length < 1) {
    return validationErrorResponse('Escreva a mensagem antes de enviar.')
  }
  if (content.length > MAX_CONTENT) {
    return validationErrorResponse(`A mensagem deve ter no máximo ${MAX_CONTENT} caracteres.`)
  }

  const id = generateToken()
  const pool = getPool()
  if (!pool) {
    return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
  }

  await withTransaction(pool, async (client) => {
    await client.query(
      `INSERT INTO chat_messages (id, thread_id, sender_id, sender_name, sender_role, content)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, threadId, actor.id, actor.name, actor.role, content],
    )
    await client.query(
      `UPDATE chat_threads SET updated_at = $2 WHERE id = $1`,
      [threadId, new Date().toISOString()],
    )
  })

  // F5 — notifica o outro lado (militante ↔ organização), never-fail, com push
  // (sem isso quem está com o app aberto só vê o ponto no próximo ciclo de 60s).
  if (isOrganizacao(actor.role)) {
    await notify(thread.member_id, {
      type: 'chat',
      payload: { senderName: actor.name, trecho: content.slice(0, 80) },
      url: '/chat',
    })
    await sendPushToMember(thread.member_id, {
      title: 'Nova mensagem da secretaria',
      body: `${actor.name}: ${content.slice(0, 80)}`,
      url: '/chat',
      tag: 'chat',
    })
  } else {
    const organizacao = await query<{ id: string }>(
      `SELECT id FROM members
        WHERE deleted_at IS NULL
          AND role IN ('admin', 'coordenador')
          AND id <> $1`,
      [actor.id],
    )
    for (const row of organizacao) {
      await notify(row.id, {
        type: 'chat',
        payload: { memberName: actor.name, trecho: content.slice(0, 80) },
        url: '/chat',
      })
      await sendPushToMember(row.id, {
        title: 'Nova mensagem no chat',
        body: `${actor.name}: ${content.slice(0, 80)}`,
        url: '/chat',
        tag: 'chat',
      })
    }
  }

  const rows = await query<MessageRow>(
    `SELECT id, thread_id, sender_id, sender_name, sender_role, content, created_at
       FROM chat_messages
      WHERE id = $1`,
    [id],
  )
  return json(toMessage(rows[0]), 201)
}
