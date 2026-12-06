// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  getMyEngagementHandler,
  getMapMembersHandler,
  getMemberHandler,
  listMembersHandler,
  updateMyProfileHandler,
} from './members.js'
import { createAccessToken } from '../lib/auth.js'
import { query } from '../lib/db.js'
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
}))

function makeContext(overrides: {
  method?: string
  url?: string
  headers?: Record<string, string>
  body?: Record<string, unknown>
  params?: Record<string, string>
} = {}): RouteContext {
  const method = overrides.method ?? 'GET'
  const url = new URL(overrides.url ?? 'http://localhost/api/members/me/engagement')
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

beforeEach(() => {
  vi.resetAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

function token(memberId: string): string {
  return createAccessToken(memberId)
}

function engagementRow(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 'eng1',
    member_id: 'm1',
    type: 'check-in',
    occurred_at: new Date('2026-01-01T10:00:00Z'),
    quantity: 1,
    reference_id: null,
    ...overrides,
  }
}

function memberRow(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 'm1',
    name: 'Ana Silva',
    email: 'ana@exemplo.com',
    role: 'militante',
    city: 'São Paulo',
    state: 'SP',
    avatar_url: null,
    lat: -23.5505,
    lng: -46.6333,
    map_precision: 'district',
    engagement_points: 0,
    bio: null,
    joined_at: new Date('2026-01-01T00:00:00Z'),
    onboarding_completed: false,
    contact: null,
    ...overrides,
  }
}

describe('rotas de membros', () => {
  describe('GET /members', () => {
    it('retorna 200 com itens, paginação e facetas de cidades', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '2' }])
      vi.mocked(query).mockResolvedValueOnce([
        memberRow({ id: 'm1', name: 'Ana Silva' }),
        memberRow({ id: 'm2', name: 'Bruno Lima', city: 'Recife', state: 'PE' }),
      ])
      vi.mocked(query).mockResolvedValueOnce([
        { city: 'Recife', state: 'PE', count: '1' },
        { city: 'São Paulo', state: 'SP', count: '1' },
      ])

      const ctx = makeContext({
        url: 'http://localhost/api/members',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await listMembersHandler(ctx)
      const body = (await res.json()) as {
        items: { id: string; name: string }[]
        pagination: { page: number; pageSize: number; total: number; totalPages: number }
        facets: { cities: { city: string; state: string; count: number }[] }
      }

      expect(res.status).toBe(200)
      expect(body.items).toHaveLength(2)
      expect(body.items[0].name).toBe('Ana Silva')
      expect(body.pagination).toEqual({ page: 1, pageSize: 12, total: 2, totalPages: 1 })
      expect(body.facets.cities).toEqual([
        { city: 'Recife', state: 'PE', count: 1 },
        { city: 'São Paulo', state: 'SP', count: 1 },
      ])
    })

    it('não expõe o e-mail na projeção resumida', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '1' }])
      vi.mocked(query).mockResolvedValueOnce([memberRow()])
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await listMembersHandler(ctx)
      const body = (await res.json()) as { items: { email?: string }[] }

      expect(body.items[0].email).toBeUndefined()
    })

    it('retorna 401 sem token', async () => {
      const ctx = makeContext({ url: 'http://localhost/api/members' })
      const res = await listMembersHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })

    it('aplica os filtros de cidade, papel e busca textual', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        url: 'http://localhost/api/members?city=Recife&role=admin&q=ana',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      await listMembersHandler(ctx)

      const [sql, values] = vi.mocked(query).mock.calls[1]
      expect(sql).toContain('city = $1')
      expect(sql).toContain('role = $2')
      expect(sql).toContain('name ILIKE $3')
      // Os três primeiros valores são os filtros; os últimos são o LIMIT/OFFSET.
      expect((values ?? []).slice(0, 3)).toEqual(['Recife', 'admin', '%ana%'])
      expect((values ?? []).slice(3)).toEqual([12, 0])
    })

    it('escapa os curingas do SQL no termo de busca', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        url: 'http://localhost/api/members?q=100%25_',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      await listMembersHandler(ctx)

      const values = vi.mocked(query).mock.calls[1][1] ?? []
      // `%` e `_` viram curingas literais: sem escape, o termo traria a lista inteira.
      expect(values[0]).toBe('%100\\%\\_%')
    })

    it('limita o tamanho da página e ignora valores inválidos', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        url: 'http://localhost/api/members?page=0&pageSize=9999',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await listMembersHandler(ctx)
      const body = (await res.json()) as { pagination: { page: number; pageSize: number } }

      expect(body.pagination.page).toBe(1)
      expect(body.pagination.pageSize).toBe(100)
    })

    it('calcula o total de páginas', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '25' }])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        url: 'http://localhost/api/members?page=2&pageSize=10',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await listMembersHandler(ctx)
      const body = (await res.json()) as { pagination: { totalPages: number } }

      expect(body.pagination.totalPages).toBe(3)
    })
  })

  describe('GET /members/me/engagement', () => {
    it('retorna 200 com o histórico de engajamento', async () => {
      vi.mocked(query).mockResolvedValueOnce([engagementRow()])

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await getMyEngagementHandler(ctx)
      const body = (await res.json()) as { id: string; type: string }[]

      expect(res.status).toBe(200)
      expect(body).toHaveLength(1)
      expect(body[0].id).toBe('eng1')
      expect(body[0].type).toBe('check-in')
    })

    it('retorna 401 sem token', async () => {
      const ctx = makeContext()
      const res = await getMyEngagementHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })
  })

  describe('GET /members/map', () => {
    it('retorna membros com mascaramento aplicado', async () => {
      vi.mocked(query).mockResolvedValueOnce([memberRow()])

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await getMapMembersHandler(ctx)
      const body = (await res.json()) as { coordinatesObfuscated: boolean }[]

      expect(res.status).toBe(200)
      expect(body).toHaveLength(1)
      expect(body[0].coordinatesObfuscated).toBe(true)
    })

    it('filtra por cidade', async () => {
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        url: 'http://localhost/api/members/map?city=Rio%20de%20Janeiro',
      })
      await getMapMembersHandler(ctx)

      expect(vi.mocked(query).mock.calls[0][1]).toContain('Rio de Janeiro')
    })
  })

  describe('GET /members/:memberId', () => {
    it('retorna o perfil público', async () => {
      vi.mocked(query).mockResolvedValueOnce([memberRow()])

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { memberId: 'm1' },
      })
      const res = await getMemberHandler(ctx)
      const body = (await res.json()) as { id: string; email: string | undefined }

      expect(res.status).toBe(200)
      expect(body.id).toBe('m1')
      // Perfil público não deve expor email
      expect(body.email).toBeUndefined()
    })

    it('retorna 404 quando não encontrado', async () => {
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { memberId: 'inexistente' },
      })
      const res = await getMemberHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(404)
      expect(body.code).toBe('member_not_found')
    })
  })

  describe('PUT /members/me', () => {
    it('atualiza o perfil e retorna 200', async () => {
      vi.mocked(query).mockResolvedValueOnce([]) // UPDATE
      vi.mocked(query).mockResolvedValueOnce([
        memberRow({ name: 'Ana Souza' }),
      ]) // SELECT após UPDATE

      const ctx = makeContext({
        method: 'PUT',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: {
          name: 'Ana Souza',
          city: 'Rio de Janeiro',
          state: 'RJ',
          map_precision: 'exact',
        },
      })
      const res = await updateMyProfileHandler(ctx)
      const body = (await res.json()) as { id: string; name: string }

      expect(res.status).toBe(200)
      expect(body.id).toBe('m1')
      expect(body.name).toBe('Ana Souza')
    })

    it('retorna 400 quando o nome é muito curto', async () => {
      const ctx = makeContext({
        method: 'PUT',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { name: 'Ab' },
      })
      const res = await updateMyProfileHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })
  })
})
