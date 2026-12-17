// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  createMemberInteractionHandler,
  listMemberInteractionsHandler,
} from './interactions.js'
import { createAccessToken } from '../lib/auth.js'
import { query } from '../lib/db.js'
import type { RouteContext } from '../lib/types.js'

const { clientQuery } = vi.hoisted(() => ({ clientQuery: vi.fn() }))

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

function makeContext(overrides: {
  headers?: Record<string, string>
  body?: Record<string, unknown>
  params?: Record<string, string>
} = {}): RouteContext {
  const url = new URL('http://localhost/api/members/m2/interactions')
  const request = new Request(url.toString(), {
    method: 'GET',
    headers: new Headers(overrides.headers ?? {}),
  })
  return {
    request,
    url,
    path: url.pathname.replace(/^\/api/, ''),
    params: overrides.params ?? { memberId: 'm2' },
    body: overrides.body,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  clientQuery.mockResolvedValue({ rowCount: 1, rows: [] })
})

afterEach(() => {
  vi.restoreAllMocks()
})

function token(memberId: string): string {
  return createAccessToken(memberId)
}

/** Papel do ator (`requireOrganizer` consulta o papel no banco). */
function actorRole(role: string): void {
  vi.mocked(query).mockResolvedValueOnce([{ id: 'm1', name: 'Ada Admin', role }])
}

describe('interações do admin (F3)', () => {
  describe('POST /members/:memberId/interactions', () => {
    it('registra a interação, notifica o militante e devolve 201', async () => {
      actorRole('admin')
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm2' }]) // militante alvo existe
      vi.mocked(query).mockResolvedValueOnce([]) // INSERT
      vi.mocked(query).mockResolvedValueOnce([]) // audit_log
      vi.mocked(query).mockResolvedValueOnce([]) // notificação (F5)
      vi.mocked(query).mockResolvedValueOnce([
        {
          id: 'i1',
          admin_id: 'm1',
          admin_name: 'Ada Admin',
          member_id: 'm2',
          type: 'ligacao',
          notes: 'Primeiro contato',
          occurred_at: new Date('2026-12-16T10:00:00Z'),
          created_at: new Date('2026-12-16T10:00:00Z'),
        },
      ]) // re-leitura da gravação

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { memberId: 'm2' },
        body: { type: 'ligacao', notes: 'Primeiro contato' },
      })
      const res = await createMemberInteractionHandler(ctx)
      const body = (await res.json()) as {
        id: string
        adminName: string
        memberId: string
        type: string
        notes?: string
        occurredAt: string
      }

      expect(res.status).toBe(201)
      expect(body.adminName).toBe('Ada Admin')
      expect(body.memberId).toBe('m2')
      expect(body.type).toBe('ligacao')
      expect(body.notes).toBe('Primeiro contato')

      // F5 — o militante recebe a notificação (INSERT com o tipo `interacao`).
      const notificacoes = vi
        .mocked(query)
        .mock.calls.filter((call) => String(call[0]).includes('INSERT INTO notifications'))
      expect(notificacoes).toHaveLength(1)
      const valores = notificacoes[0][1] as unknown[]
      expect(String(valores[2])).toBe('interacao')
      expect(String(valores[4])).toBe('/perfil')
    })

    it('usa a data informada e grava o snapshot do nome do admin', async () => {
      actorRole('coordenador')
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm2' }]) // alvo existe
      vi.mocked(query).mockResolvedValueOnce([]) // INSERT
      vi.mocked(query).mockResolvedValueOnce([]) // audit_log
      vi.mocked(query).mockResolvedValueOnce([]) // notificação (F5)
      vi.mocked(query).mockResolvedValueOnce([
        {
          id: 'i1',
          admin_id: 'm1',
          admin_name: 'Ada Admin',
          member_id: 'm2',
          type: 'encontro',
          notes: null,
          occurred_at: new Date('2026-12-10T14:00:00Z'),
          created_at: new Date('2026-12-16T10:00:00Z'),
        },
      ])

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { memberId: 'm2' },
        body: { type: 'encontro', occurredAt: '2026-12-10T14:00:00.000Z' },
      })
      const res = await createMemberInteractionHandler(ctx)
      const body = (await res.json()) as { occurredAt: string; notes?: string }

      expect(res.status).toBe(201)
      expect(body.occurredAt).toBe('2026-12-10T14:00:00.000Z')
      expect(body.notes).toBeUndefined()

      const insert = vi
        .mocked(query)
        .mock.calls.find((call) => String(call[0]).includes('INSERT INTO member_interactions'))
      const valores = (insert?.[1] ?? []) as unknown[]
      // Snapshot do nome do admin (o histórico sobrevive à remoção dele).
      expect(valores[2]).toBe('Ada Admin')
    })

    it('devolve 403 para o militante comum', async () => {
      actorRole('militante')

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { memberId: 'm2' },
        body: { type: 'ligacao' },
      })
      const res = await createMemberInteractionHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(403)
      expect(body.code).toBe('forbidden')
    })

    it('devolve 404 quando o militante alvo não existe', async () => {
      actorRole('admin')
      vi.mocked(query).mockResolvedValueOnce([]) // alvo inexistente

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { memberId: 'zz' },
        body: { type: 'ligacao' },
      })
      const res = await createMemberInteractionHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(404)
      expect(body.code).toBe('member_not_found')
    })

    it('devolve 400 para tipo inválido', async () => {
      actorRole('admin')
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm2' }]) // alvo existe

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { memberId: 'm2' },
        body: { type: 'chamada de vídeo' },
      })
      const res = await createMemberInteractionHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })
  })

  describe('GET /members/:memberId/interactions', () => {
    it('devolve o histórico em ordem decrescente', async () => {
      actorRole('admin')
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm2' }]) // alvo existe
      vi.mocked(query).mockResolvedValueOnce([
        {
          id: 'i2',
          admin_id: null,
          admin_name: 'Ada (removida)',
          member_id: 'm2',
          type: 'reuniao',
          notes: 'Pauta do núcleo',
          occurred_at: new Date('2026-12-15T10:00:00Z'),
          created_at: new Date('2026-12-15T10:00:00Z'),
        },
        {
          id: 'i1',
          admin_id: 'm1',
          admin_name: 'Ada Admin',
          member_id: 'm2',
          type: 'ligacao',
          notes: null,
          occurred_at: new Date('2026-12-10T10:00:00Z'),
          created_at: new Date('2026-12-10T10:00:00Z'),
        },
      ])

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { memberId: 'm2' },
      })
      const res = await listMemberInteractionsHandler(ctx)
      const body = (await res.json()) as Array<{
        id: string
        adminId?: string
        adminName: string
        type: string
        notes?: string
      }>

      expect(res.status).toBe(200)
      expect(body).toHaveLength(2)
      // Mais recente primeiro.
      expect(body[0].id).toBe('i2')
      // Snapshot preserva o nome mesmo sem admin (removido).
      expect(body[0].adminName).toBe('Ada (removida)')
      expect(body[0].adminId).toBeUndefined()
      expect(body[1].notes).toBeUndefined()
    })

    it('devolve 403 sem papel de organização', async () => {
      actorRole('militante')

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { memberId: 'm2' },
      })
      const res = await listMemberInteractionsHandler(ctx)

      expect(res.status).toBe(403)
    })
  })
})
