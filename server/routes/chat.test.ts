// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  createChatMessageHandler,
  createChatThreadHandler,
  listChatMessagesHandler,
  listChatThreadsHandler,
} from './chat.js'
import { createAccessToken } from '../lib/auth.js'
import { query } from '../lib/db.js'
import type { RouteContext } from '../lib/types.js'

const { clientQuery, sendPushToMember } = vi.hoisted(() => ({
  clientQuery: vi.fn(),
  sendPushToMember: vi.fn(),
}))

vi.mock('../lib/env.js', () => ({
  parseEnv: vi.fn(() => ({
    ok: true,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      DATABASE_URL: 'postgresql://u:p@host/db?sslmode=verify-full',
      RESEND_API_KEY: 're_test_1234567890abcdef',
      EMAIL_FROM: 'contato@lulafreire.com.br',
      SESSION_SECRET: 'teste-de-sessao-com-mais-de-32-caracteres',
    },
  })),
  getEnv: vi.fn(() => ({
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    DATABASE_URL: 'postgresql://u:p@host/db?sslmode=verify-full',
    RESEND_API_KEY: 're_test_1234567890abcdef',
    EMAIL_FROM: 'contato@lulafreire.com.br',
    SESSION_SECRET: 'teste-de-sessao-com-mais-de-32-caracteres',
  })),
}))

vi.mock('../lib/db.js', () => ({
  query: vi.fn(),
  getPool: vi.fn(() => ({ connect: vi.fn() })),
  withTransaction: vi.fn(
    async (_pool: unknown, callback: (client: unknown) => Promise<unknown>) =>
      callback({ query: clientQuery, release: vi.fn() }),
  ),
}))

vi.mock('../lib/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}))

// O push é entregue por fora (nunca falha, consultas de assinatura não afetam a fila).
vi.mock('../lib/push.js', () => ({ sendPushToMember }))

function makeContext(overrides: {
  token?: string
  body?: Record<string, unknown>
  params?: Record<string, string>
  url?: string
} = {}): RouteContext {
  const url = new URL(overrides.url ?? 'http://localhost/api/chat/threads')
  const headers: Record<string, string> = {}
  if (overrides.token) headers.authorization = 'Bearer ' + overrides.token
  const request = new Request(url.toString(), { method: 'GET', headers })
  return {
    request,
    url,
    path: url.pathname.replace(/^\/api/, ''),
    params: overrides.params ?? {},
    body: overrides.body,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  sendPushToMember.mockReset()
  clientQuery.mockResolvedValue({ rowCount: 1, rows: [] })
})

afterEach(() => {
  vi.restoreAllMocks()
})

function token(memberId: string): string {
  return createAccessToken(memberId)
}

function threadRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 't1',
    member_id: 'm2',
    status: 'open',
    created_at: new Date('2026-12-16T10:00:00Z'),
    updated_at: new Date('2026-12-16T10:00:00Z'),
    ...overrides,
  }
}

function messageRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'msg1',
    thread_id: 't1',
    sender_id: 'm2',
    sender_name: 'Bruno Militante',
    sender_role: 'militante',
    content: 'Olá, secretaria!',
    created_at: new Date('2026-12-16T10:01:00Z'),
    ...overrides,
  }
}

/** Extrai os INSERTs de notificação (F5) e o tipo/URL de cada um. */
function notificacoes(): Array<{ tipo: string; url: string; destinatario: string }> {
  return vi
    .mocked(query)
    .mock.calls.filter((call) => String(call[0]).includes('INSERT INTO notifications'))
    .map((call) => {
      const valores = call[1] as unknown[]
      return {
        destinatario: String(valores[1]),
        tipo: String(valores[2]),
        url: String(valores[4]),
      }
    })
}

describe('chat militante ↔ secretaria (F4)', () => {
  describe('POST /chat/threads', () => {
    it('abre o canal e notifica a organização', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm2', name: 'Bruno', role: 'militante' }]) // ator
      vi.mocked(query).mockResolvedValueOnce([]) // sem conversa existente
      vi.mocked(query).mockResolvedValueOnce([]) // INSERT
      vi.mocked(query).mockResolvedValueOnce([]) // audit_log
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm1' }, { id: 'm3' }]) // organização
      vi.mocked(query).mockResolvedValueOnce([]) // notificação m1
      vi.mocked(query).mockResolvedValueOnce([]) // notificação m3
      vi.mocked(query).mockResolvedValueOnce([threadRow({ member_id: 'm2' })]) // re-leitura

      const ctx = makeContext({ token: token('m2') })
      const res = await createChatThreadHandler(ctx)
      const body = (await res.json()) as { id: string; memberId: string; status: string }

      expect(res.status).toBe(201)
      expect(body.memberId).toBe('m2')
      expect(body.status).toBe('open')

      // F5 — cada admin/coordenador recebe a notificação de chat aberto.
      const avisos = notificacoes()
      expect(avisos).toHaveLength(2)
      expect(avisos.every((a) => a.tipo === 'chat')).toBe(true)
      expect(avisos.every((a) => a.url === '/chat')).toBe(true)
      // C8/PWA — e o push também (entrega instantânea com o app fechado).
      expect(sendPushToMember).toHaveBeenCalledTimes(2)
    })

    it('é idempotente: conversa já existente devolve 200 com a mesma', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm2', name: 'Bruno', role: 'militante' }]) // ator
      vi.mocked(query).mockResolvedValueOnce([threadRow({ member_id: 'm2' })]) // existente

      const ctx = makeContext({ token: token('m2') })
      const res = await createChatThreadHandler(ctx)
      const body = (await res.json()) as { id: string }

      expect(res.status).toBe(200)
      expect(body.id).toBe('t1')
      expect(notificacoes()).toHaveLength(0)
    })

    it('a secretaria não abre conversa consigo mesma', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm1', name: 'Ada', role: 'admin' }]) // ator

      const ctx = makeContext({ token: token('m1') })
      const res = await createChatThreadHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })

    it('devolve 401 sem token', async () => {
      const res = await createChatThreadHandler(makeContext())
      expect(res.status).toBe(401)
    })
  })

  describe('GET /chat/threads', () => {
    it('o militante vê apenas a própria conversa', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm2', name: 'Bruno', role: 'militante' }]) // ator
      vi.mocked(query).mockResolvedValueOnce([
        threadRow({
          member_id: 'm2',
          member_name: 'Bruno Militante',
          last_message: 'Olá, secretaria!',
          last_message_at: new Date('2026-12-16T10:01:00Z'),
        }),
      ])

      const ctx = makeContext({ token: token('m2') })
      const res = await listChatThreadsHandler(ctx)
      const body = (await res.json()) as Array<{
        id: string
        memberName?: string
        lastMessage?: string
      }>

      expect(res.status).toBe(200)
      expect(body).toHaveLength(1)
      expect(body[0].lastMessage).toBe('Olá, secretaria!')

      // O filtro por participante está na consulta.
      const sql = String(vi.mocked(query).mock.calls[1][0])
      expect(sql).toContain('WHERE t.member_id')
    })

    it('a organização vê todas as conversas, com o nome do militante', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm1', name: 'Ada', role: 'admin' }]) // ator
      vi.mocked(query).mockResolvedValueOnce([
        threadRow({ member_name: 'Bruno Militante', last_message: 'Olá!' }),
        threadRow({ id: 't2', member_id: 'm3', member_name: 'Carla', last_message: 'Bom dia' }),
      ])

      const ctx = makeContext({ token: token('m1') })
      const res = await listChatThreadsHandler(ctx)
      const body = (await res.json()) as Array<{ id: string; memberName?: string }>

      expect(res.status).toBe(200)
      expect(body).toHaveLength(2)
      expect(body[0].memberName).toBe('Bruno Militante')

      // Sem filtro de participante (a organização vê todas).
      const sql = String(vi.mocked(query).mock.calls[1][0])
      expect(sql).not.toContain('WHERE t.member_id')
    })
  })

  describe('GET /chat/threads/:threadId/messages', () => {
    it('o participante lê as mensagens (mais antigas primeiro)', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm2', name: 'Bruno', role: 'militante' }]) // ator
      vi.mocked(query).mockResolvedValueOnce([threadRow({ member_id: 'm2' })]) // conversa
      vi.mocked(query).mockResolvedValueOnce([
        messageRow({}),
        messageRow({
          id: 'msg2',
          sender_id: 'm1',
          sender_name: 'Ada Admin',
          sender_role: 'admin',
          content: 'Olá, Bruno!',
          created_at: new Date('2026-12-16T10:05:00Z'),
        }),
      ])

      const ctx = makeContext({ token: token('m2'), params: { threadId: 't1' } })
      const res = await listChatMessagesHandler(ctx)
      const body = (await res.json()) as Array<{ id: string; senderRole: string }>

      expect(res.status).toBe(200)
      expect(body).toHaveLength(2)
      expect(body[0].id).toBe('msg1')
      expect(body[1].senderRole).toBe('admin')
    })

    it('terceiro não participante recebe 404', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm9', name: 'Zeca', role: 'militante' }]) // ator
      vi.mocked(query).mockResolvedValueOnce([threadRow({ member_id: 'm2' })]) // conversa alheia

      const ctx = makeContext({ token: token('m9'), params: { threadId: 't1' } })
      const res = await listChatMessagesHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(404)
      expect(body.code).toBe('thread_not_found')
    })
  })

  describe('POST /chat/threads/:threadId/messages', () => {
    it('mensagem do militante notifica a organização', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm2', name: 'Bruno', role: 'militante' }]) // ator
      vi.mocked(query).mockResolvedValueOnce([threadRow({ member_id: 'm2' })]) // conversa
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm1' }, { id: 'm3' }]) // organização (destinatários)
      vi.mocked(query).mockResolvedValueOnce([]) // notificação m1
      vi.mocked(query).mockResolvedValueOnce([]) // notificação m3
      vi.mocked(query).mockResolvedValueOnce([messageRow()]) // re-leitura

      const ctx = makeContext({
        token: token('m2'),
        params: { threadId: 't1' },
        body: { content: 'Olá, secretaria!' },
      })
      const res = await createChatMessageHandler(ctx)
      console.log(String.fromCharCode(35)+String.fromCharCode(35), vi.mocked(query).mock.calls.map((c,i)=>i+String.fromCharCode(58)+String(c[0]).slice(0,50).replace(/\s+/g,String.fromCharCode(32))).join(String.fromCharCode(124)))
      const body = (await res.json()) as { content: string; senderRole: string }

      expect(res.status).toBe(201)
      expect(body.content).toBe('Olá, secretaria!')
      expect(body.senderRole).toBe('militante')

      const avisos = notificacoes()
      expect(avisos).toHaveLength(2)
      expect(avisos.every((a) => a.tipo === 'chat')).toBe(true)
    })

    it('resposta da organização notifica o militante da conversa', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm1', name: 'Ada', role: 'admin' }]) // ator
      vi.mocked(query).mockResolvedValueOnce([threadRow({ member_id: 'm2' })]) // conversa
      vi.mocked(query).mockResolvedValueOnce([]) // notificação do militante
      vi.mocked(query).mockResolvedValueOnce([
        messageRow({ sender_id: 'm1', sender_name: 'Ada Admin', sender_role: 'admin' }),
      ])

      const ctx = makeContext({
        token: token('m1'),
        params: { threadId: 't1' },
        body: { content: 'Resolvido, Bruno!' },
      })
      const res = await createChatMessageHandler(ctx)
      const body = (await res.json()) as { senderRole: string }

      expect(res.status).toBe(201)
      expect(body.senderRole).toBe('admin')

      const avisos = notificacoes()
      expect(avisos).toHaveLength(1)
      expect(avisos[0].destinatario).toBe('m2')
      // C8/PWA — push imediato para o militante (não depende do ciclo de 60s).
      expect(sendPushToMember).toHaveBeenCalledWith('m2', expect.objectContaining({ url: '/chat' }))
    })

    it('conversa encerrada recusa mensagem do militante (409)', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm2', name: 'Bruno', role: 'militante' }]) // ator
      vi.mocked(query).mockResolvedValueOnce([threadRow({ member_id: 'm2', status: 'closed' })])

      const ctx = makeContext({
        token: token('m2'),
        params: { threadId: 't1' },
        body: { content: 'Reabre, por favor' },
      })
      const res = await createChatMessageHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(409)
      expect(body.code).toBe('thread_closed')
    })

    it('recusa mensagem vazia', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm2', name: 'Bruno', role: 'militante' }]) // ator
      vi.mocked(query).mockResolvedValueOnce([threadRow({ member_id: 'm2' })])

      const ctx = makeContext({
        token: token('m2'),
        params: { threadId: 't1' },
        body: { content: '   ' },
      })
      const res = await createChatMessageHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })
  })
})
