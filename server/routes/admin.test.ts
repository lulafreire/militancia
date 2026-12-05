// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  getAdminSummaryHandler,
  listAdminMembersHandler,
  updateMemberRoleHandler,
  listReportsHandler,
  updateReportHandler,
  moderatePostHandler,
  getAdminMetricsHandler,
  listAuditEntriesHandler,
} from './admin.js'
import { createAccessToken } from '../lib/auth.js'
import { query } from '../lib/db.js'
import type { PoolClient } from 'pg'
import type { RouteContext } from '../lib/types.js'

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
  getPool: vi.fn(() => ({
    connect: vi.fn(() => ({
      query: vi.fn(),
      release: vi.fn(),
    })),
  })),
  withTransaction: vi.fn(async (_pool: unknown, callback: (client: never) => Promise<unknown>) => {
    const client = {
      query: vi.fn(),
      release: vi.fn(),
    }
    await client.query('begin')
    const result = await callback(client as never)
    await client.query('commit')
    return result
  }),
}))

function makeContext(
  overrides: {
    method?: string
    url?: string
    headers?: Record<string, string>
    body?: Record<string, unknown>
    params?: Record<string, string>
  } = {},
): RouteContext {
  const method = overrides.method ?? 'GET'
  const url = new URL(overrides.url ?? 'http://localhost/api/admin/summary')
  const headers = new Headers(overrides.headers ?? {})
  const request = new Request(url.toString(), { method, headers })
  return {
    request,
    url,
    path: url.pathname.replace(/^\/api/, ''),
    params: overrides.params ?? {},
    body: overrides.body,
  }
}

/** Corpo JSON de uma resposta, já desserializado. */
async function bodyOf<T = Record<string, unknown>>(response: Response): Promise<T> {
  return (await response.json()) as T
}

/**
 * Cliente de transação falso.
 *
 * O `pg` exige o `PoolClient` completo, mas a rota só usa `query`; o cast é seguro
 * porque o mock é um `PoolClient` funcional para os efeitos do teste.
 */
function fakeClient(
  query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }>,
): PoolClient {
  return { query: vi.fn(query), release: vi.fn() } as unknown as PoolClient
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(query).mockResolvedValue([])
})

afterEach(() => {
  vi.restoreAllMocks()
})

function token(memberId: string): string {
  return createAccessToken(memberId)
}

const ADMIN = { id: 'admin-1', name: 'Admin Fulano', role: 'admin' }

/** Resposta da consulta que resolve o papel do ator autenticado. */
function actorRow(role: string): Record<string, unknown> {
  return { id: ADMIN.id, name: ADMIN.name, role }
}

function memberRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const now = new Date('2026-12-01T10:00:00.000Z')
  return {
    id: 'member-1',
    name: 'Ana Souza',
    email: 'ana@example.org',
    role: 'militante',
    city: 'Rio de Janeiro',
    state: 'RJ',
    avatar_url: null,
    lat: -22.9068,
    lng: -43.1729,
    map_precision: 'district',
    engagement_points: 320,
    bio: 'Bio',
    joined_at: now,
    onboarding_completed: true,
    ...overrides,
  }
}

function reportRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'report-1',
    target_type: 'post',
    target_id: 'post-1',
    reporter_id_snapshot: 'member-9',
    reason: 'spam',
    details: null,
    status: 'open',
    resolved_at: null,
    resolved_by: null,
    created_at: new Date('2026-12-01T09:00:00.000Z'),
    ...overrides,
  }
}

describe('painel admin no servidor (sprint B6)', () => {
  describe('autorização por papel', () => {
    it('devolve 401 quando não há token de acesso', async () => {
      const response = await getAdminSummaryHandler(makeContext())

      expect(response.status).toBe(401)
      await expect(response.json()).resolves.toMatchObject({ code: 'missing_access_token' })
    })

    it('devolve 401 quando o token é inválido ou expirado', async () => {
      const response = await getAdminSummaryHandler(
        makeContext({ headers: { authorization: 'Bearer token.invalido' } }),
      )

      expect(response.status).toBe(401)
      await expect(response.json()).resolves.toMatchObject({ code: 'invalid_access_token' })
    })

    it('devolve 401 quando a sessão não existe mais no banco', async () => {
      vi.mocked(query).mockResolvedValueOnce([])

      const response = await getAdminSummaryHandler(
        makeContext({ headers: { authorization: `Bearer ${token('admin-1')}` } }),
      )

      expect(response.status).toBe(401)
      await expect(response.json()).resolves.toMatchObject({ code: 'session_not_found' })
    })

    it('devolve 403 para-paper insuficiente (militante e coordenador)', async () => {
      for (const role of ['militante', 'coordenador']) {
        vi.mocked(query).mockResolvedValueOnce([actorRow(role)])

        const response = await getAdminSummaryHandler(
          makeContext({ headers: { authorization: `Bearer ${token(ADMIN.id)}` } }),
        )

        expect(response.status, `papel ${role}`).toBe(403)
        await expect(response.json()).resolves.toMatchObject({ code: 'forbidden' })
      }
    })

    it('libera a rota para-paper admin', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
      vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
      vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
      vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])

      const response = await getAdminSummaryHandler(
        makeContext({ headers: { authorization: `Bearer ${token(ADMIN.id)}` } }),
      )

      expect(response.status).toBe(200)
    })

    it('protege todas as rotas do painel com 403', async () => {
      const auth = { authorization: `Bearer ${token(ADMIN.id)}` }
      const calls: Array<[string, RouteContext]> = [
        ['summary', makeContext({ headers: auth })],
        ['members', makeContext({ url: 'http://localhost/api/admin/members', headers: auth })],
        [
          'role',
          makeContext({
            method: 'PATCH',
            url: 'http://localhost/api/admin/members/m1/role',
            body: { role: 'admin' },
            params: { memberId: 'm1' },
            headers: auth,
          }),
        ],
        ['reports', makeContext({ url: 'http://localhost/api/admin/reports', headers: auth })],
        [
          'report',
          makeContext({
            method: 'PATCH',
            url: 'http://localhost/api/admin/reports/r1',
            body: { status: 'resolved' },
            params: { reportId: 'r1' },
            headers: auth,
          }),
        ],
        [
          'moderation',
          makeContext({
            method: 'POST',
            url: 'http://localhost/api/admin/posts/p1/moderation',
            body: { action: 'remove' },
            params: { postId: 'p1' },
            headers: auth,
          }),
        ],
        [
          'metrics',
          makeContext({
            url: 'http://localhost/api/admin/metrics?from=2026-12-01&to=2026-12-02',
            headers: auth,
          }),
        ],
        ['audit', makeContext({ url: 'http://localhost/api/admin/audit', headers: auth })],
      ]

      const handlers = [
        getAdminSummaryHandler,
        listAdminMembersHandler,
        updateMemberRoleHandler,
        listReportsHandler,
        updateReportHandler,
        moderatePostHandler,
        getAdminMetricsHandler,
        listAuditEntriesHandler,
      ]

      for (const [index, handler] of handlers.entries()) {
        vi.mocked(query).mockResolvedValueOnce([actorRow('militante')])
        const [, context] = calls[index]

        const response = await handler(context)

        expect(response.status, calls[index][0]).toBe(403)
      }
    })
  })

  describe('GET /admin/summary', () => {
    it('devolve os totais e as séries do painel', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(query).mockResolvedValueOnce([{ count: '20' }])
      vi.mocked(query).mockResolvedValueOnce([{ count: '12' }])
      vi.mocked(query).mockResolvedValueOnce([{ count: '8' }])
      vi.mocked(query).mockResolvedValueOnce([{ count: '33' }])
      vi.mocked(query).mockResolvedValueOnce([memberRow({ engagement_points: 1200 })])
      vi.mocked(query).mockResolvedValueOnce([{ name: 'Ana Souza', posts: '7' }])
      vi.mocked(query).mockResolvedValueOnce([{ level: 'ouro', count: '4' }])

      const response = await getAdminSummaryHandler(
        makeContext({ headers: { authorization: `Bearer ${token(ADMIN.id)}` } }),
      )

      expect(response.status).toBe(200)
      const body = await bodyOf<{
        totalMembers: number
        totalPosts: number
        totalEvents: number
        totalRsvps: number
        topMilitants: Array<{ points: number; level: string }>
        postsByAuthor: Array<{ name: string; posts: number }>
        membersByLevel: Array<{ level: string; count: number; color: string }>
      }>(response)
      expect(body.totalMembers).toBe(20)
      expect(body.totalPosts).toBe(12)
      expect(body.totalEvents).toBe(8)
      expect(body.totalRsvps).toBe(33)
      expect(body.topMilitants[0].points).toBe(1200)
      expect(body.topMilitants[0].level).toBe('lider')
      expect(body.postsByAuthor).toEqual([{ name: 'Ana Souza', posts: 7 }])
      expect(body.membersByLevel.find((l) => l.level === 'Ouro')).toEqual({
        level: 'Ouro',
        count: 4,
        color: '#F9A825',
      })
    })
  })

  describe('GET /admin/members', () => {
    it('devolve a página de militantes com a paginação', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(query).mockResolvedValueOnce([{ count: '21' }])
      vi.mocked(query).mockResolvedValueOnce([memberRow()])

      const response = await listAdminMembersHandler(
        makeContext({
          url: 'http://localhost/api/admin/members?page=2&pageSize=10',
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(200)
      const body = await bodyOf<{
        items: Array<Record<string, unknown>>
        pagination: Record<string, unknown>
      }>(response)
      expect(body.items[0]).toEqual({
        id: 'member-1',
        name: 'Ana Souza',
        role: 'militante',
        city: 'Rio de Janeiro',
        state: 'RJ',
        mapPrecision: 'district',
        engagementPoints: 320,
        bio: 'Bio',
      })
      expect(body.pagination).toEqual({ page: 2, pageSize: 10, total: 21, totalPages: 3 })
    })

    it('aplica os filtros de busca e papel', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(query).mockResolvedValueOnce([{ count: '1' }])
      vi.mocked(query).mockResolvedValueOnce([memberRow()])

      await listAdminMembersHandler(
        makeContext({
          url: 'http://localhost/api/admin/members?q=Ana&role=coordenador',
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      const listCall = vi.mocked(query).mock.calls[1]
      expect(listCall[0]).toContain('ILIKE')
      expect(listCall[1]).toEqual(['%Ana%', 'coordenador'])
    })

    it('rejeita parâmetros de paginação inválidos com 400', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])

      const response = await listAdminMembersHandler(
        makeContext({
          url: 'http://localhost/api/admin/members?pageSize=500',
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(400)
    })

    it('rejeita papel inválido com 400', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])

      const response = await listAdminMembersHandler(
        makeContext({
          url: 'http://localhost/api/admin/members?role=superusuario',
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(400)
    })
  })

  describe('PATCH /admin/members/:memberId/role', () => {
    it('altera o papel e registra a ação na auditoria', async () => {
      const { withTransaction } = await import('../lib/db.js')
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(query).mockResolvedValueOnce([memberRow({ role: 'militante' })])
      vi.mocked(withTransaction).mockImplementationOnce(async (_pool, callback) => {
        const client = fakeClient(async (text) => {
          if (text.includes('UPDATE members')) {
            return { rows: [memberRow({ role: 'admin' })] }
          }
          return { rows: [] }
        })
        return callback(client)
      })

      const response = await updateMemberRoleHandler(
        makeContext({
          method: 'PATCH',
          url: 'http://localhost/api/admin/members/member-1/role',
          body: { role: 'admin' },
          params: { memberId: 'member-1' },
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(200)
      const body = await bodyOf<{ role: string }>(response)
      expect(body.role).toBe('admin')
    })

    it('grava a entrada de auditoria com a transição de papel', async () => {
      const { withTransaction } = await import('../lib/db.js')
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(query).mockResolvedValueOnce([memberRow({ role: 'militante' })])

      const queries: string[] = []
      vi.mocked(withTransaction).mockImplementationOnce(async (_pool, callback) => {
        const client = fakeClient(async (text) => {
          queries.push(text)
          if (text.includes('UPDATE members')) {
            return { rows: [memberRow({ role: 'admin' })] }
          }
          return { rows: [] }
        })
        return callback(client)
      })

      await updateMemberRoleHandler(
        makeContext({
          method: 'PATCH',
          url: 'http://localhost/api/admin/members/member-1/role',
          body: { role: 'admin' },
          params: { memberId: 'member-1' },
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      const insert = queries.find((sql) => sql.includes('INSERT INTO audit_log'))
      expect(insert).toBeDefined()
      expect(insert).toContain('actor_id_snapshot')
    })

    it('rejeita papel inválido com 400', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])

      const response = await updateMemberRoleHandler(
        makeContext({
          method: 'PATCH',
          url: 'http://localhost/api/admin/members/member-1/role',
          body: { role: 'superusuario' },
          params: { memberId: 'member-1' },
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(400)
    })

    it('devolve 404 quando o membro não existe', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(query).mockResolvedValueOnce([])

      const response = await updateMemberRoleHandler(
        makeContext({
          method: 'PATCH',
          url: 'http://localhost/api/admin/members/inexistente/role',
          body: { role: 'admin' },
          params: { memberId: 'inexistente' },
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(404)
    })
  })

  describe('GET /admin/reports', () => {
    it('lista as denúncias', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(query).mockResolvedValueOnce([reportRow()])

      const response = await listReportsHandler(
        makeContext({
          url: 'http://localhost/api/admin/reports',
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(200)
      const body = await bodyOf<Array<Record<string, unknown>>>(response)
      expect(body[0]).toMatchObject({
        id: 'report-1',
        targetType: 'post',
        targetId: 'post-1',
        reporterId: 'member-9',
        reason: 'spam',
        status: 'open',
      })
    })
  })

  describe('PATCH /admin/reports/:reportId', () => {
    it('resolve a denúncia e audita a ação', async () => {
      const { withTransaction } = await import('../lib/db.js')
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(withTransaction).mockImplementationOnce(async (_pool, callback) => {
        const client = fakeClient(async (text) => {
          if (text.includes('UPDATE content_reports')) {
            return {
              rows: [
                reportRow({
                  status: 'resolved',
                  resolved_at: new Date('2026-12-01T12:00:00.000Z'),
                  resolved_by: ADMIN.id,
                }),
              ],
            }
          }
          return { rows: [] }
        })
        return callback(client)
      })

      const response = await updateReportHandler(
        makeContext({
          method: 'PATCH',
          url: 'http://localhost/api/admin/reports/report-1',
          body: { status: 'resolved' },
          params: { reportId: 'report-1' },
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(200)
      const body = await bodyOf<{ status: string; resolvedBy: string }>(response)
      expect(body.status).toBe('resolved')
      expect(body.resolvedBy).toBe(ADMIN.id)
    })

    it('rejeita situação inválida com 400', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])

      const response = await updateReportHandler(
        makeContext({
          method: 'PATCH',
          url: 'http://localhost/api/admin/reports/report-1',
          body: { status: 'open' },
          params: { reportId: 'report-1' },
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(400)
    })

    it('devolve 404 quando a denúncia não existe', async () => {
      const { withTransaction } = await import('../lib/db.js')
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(withTransaction).mockImplementationOnce(async (_pool, callback) => {
        const client = fakeClient(async () => ({ rows: [] }))
        return callback(client)
      })

      const response = await updateReportHandler(
        makeContext({
          method: 'PATCH',
          url: 'http://localhost/api/admin/reports/inexistente',
          body: { status: 'dismissed' },
          params: { reportId: 'inexistente' },
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(404)
    })
  })

  describe('POST /admin/posts/:postId/moderation', () => {
    it('remove a publicação e devolve 204', async () => {
      const { withTransaction } = await import('../lib/db.js')
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(withTransaction).mockImplementationOnce(async (_pool, callback) => {
        const client = fakeClient(async (text) => {
          if (text.includes('UPDATE posts')) return { rows: [{ id: 'post-1' }] }
          return { rows: [] }
        })
        return callback(client)
      })

      const response = await moderatePostHandler(
        makeContext({
          method: 'POST',
          url: 'http://localhost/api/admin/posts/post-1/moderation',
          body: { action: 'remove' },
          params: { postId: 'post-1' },
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(204)
    })

    it('restaura a publicação', async () => {
      const { withTransaction } = await import('../lib/db.js')
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      const seen: string[] = []
      vi.mocked(withTransaction).mockImplementationOnce(async (_pool, callback) => {
        const client = fakeClient(async (text, values) => {
          seen.push(text)
          if (text.includes('UPDATE posts')) {
            expect(values?.[0]).toBe('published')
            return { rows: [{ id: 'post-1' }] }
          }
          return { rows: [] }
        })
        return callback(client)
      })

      const response = await moderatePostHandler(
        makeContext({
          method: 'POST',
          url: 'http://localhost/api/admin/posts/post-1/moderation',
          body: { action: 'restore' },
          params: { postId: 'post-1' },
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(204)
      expect(seen.some((sql) => sql.includes('INSERT INTO audit_log'))).toBe(true)
    })

    it('rejeita ação inválida com 400', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])

      const response = await moderatePostHandler(
        makeContext({
          method: 'POST',
          url: 'http://localhost/api/admin/posts/post-1/moderation',
          body: { action: 'excluir' },
          params: { postId: 'post-1' },
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(400)
    })

    it('devolve 404 quando a publicação não existe', async () => {
      const { withTransaction } = await import('../lib/db.js')
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(withTransaction).mockImplementationOnce(async (_pool, callback) => {
        const client = fakeClient(async () => ({ rows: [] }))
        return callback(client)
      })

      const response = await moderatePostHandler(
        makeContext({
          method: 'POST',
          url: 'http://localhost/api/admin/posts/inexistente/moderation',
          body: { action: 'remove' },
          params: { postId: 'inexistente' },
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(404)
    })
  })

  describe('GET /admin/metrics', () => {
    it('preenche os dias sem registro com zero', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(query).mockResolvedValueOnce([
        { date: '2026-12-01', count: '3' },
        { date: '2026-12-02', count: '1' },
      ])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])

      const response = await getAdminMetricsHandler(
        makeContext({
          url: 'http://localhost/api/admin/metrics?from=2026-12-01T00:00:00.000Z&to=2026-12-03T00:00:00.000Z',
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(200)
      const body = await bodyOf<{
        rsvpByDay: Array<{ date: string; count: number }>
        memberGrowth: Array<{ date: string; count: number }>
        postsByDay: Array<{ date: string; count: number }>
      }>(response)
      expect(body.rsvpByDay).toEqual([
        { date: '2026-12-01', count: 3 },
        { date: '2026-12-02', count: 1 },
        { date: '2026-12-03', count: 0 },
      ])
      expect(body.memberGrowth[0]).toEqual({ date: '2026-12-01', count: 0 })
      expect(body.postsByDay).toHaveLength(3)
    })

    it('exige os parâmetros from e to', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])

      const response = await getAdminMetricsHandler(
        makeContext({
          url: 'http://localhost/api/admin/metrics',
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(400)
    })

    it('rejeita datas inválidas com 400', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])

      const response = await getAdminMetricsHandler(
        makeContext({
          url: 'http://localhost/api/admin/metrics?from=ontem&to=hoje',
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(400)
    })

    it('rejeita período invertido com 400', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])

      const response = await getAdminMetricsHandler(
        makeContext({
          url: 'http://localhost/api/admin/metrics?from=2026-12-31T00:00:00.000Z&to=2026-12-01T00:00:00.000Z',
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(400)
    })
  })

  describe('GET /admin/audit', () => {
    it('devolve as entradas mais recentes primeiro', async () => {
      vi.mocked(query).mockResolvedValueOnce([actorRow('admin')])
      vi.mocked(query).mockResolvedValueOnce([
        {
          id: 'audit-1',
          actor_id_snapshot: 'admin-1',
          actor_name: 'Admin Fulano',
          action: 'member.role.update',
          target_type: 'member',
          target_id: 'member-1',
          details: 'militante → admin',
          created_at: new Date('2026-12-01T12:00:00.000Z'),
        },
      ])

      const response = await listAuditEntriesHandler(
        makeContext({
          url: 'http://localhost/api/admin/audit',
          headers: { authorization: `Bearer ${token(ADMIN.id)}` },
        }),
      )

      expect(response.status).toBe(200)
      const body = await bodyOf<Array<Record<string, unknown>>>(response)
      expect(body[0]).toEqual({
        id: 'audit-1',
        actorId: 'admin-1',
        actorName: 'Admin Fulano',
        action: 'member.role.update',
        targetType: 'member',
        targetId: 'member-1',
        createdAt: '2026-12-01T12:00:00.000Z',
        details: 'militante → admin',
      })
    })
  })
})
