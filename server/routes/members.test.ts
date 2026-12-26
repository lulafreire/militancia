// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  changeMyPasswordHandler,
  deleteMyAccountHandler,
  deleteMyAvatarHandler,
  exportMyDataHandler,
  getMyEngagementHandler,
  getMapMembersHandler,
  getMemberHandler,
  getNotificationPreferencesHandler,
  listMembersHandler,
  updateMyProfileHandler,
  updateNotificationPreferencesHandler,
  uploadMyAvatarHandler,
} from './members.js'
import { createAccessToken, hashPassword } from '../lib/auth.js'
import { getPool, query } from '../lib/db.js'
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
  // O cliente da transação é o mesmo em todas as chamadas: assim o teste
  // consegue inspecionar as instruções gravadas.
  withTransaction: vi.fn(
    async (_pool: unknown, callback: (client: unknown) => Promise<unknown>) =>
      callback({ query: clientQuery, release: vi.fn() }),
  ),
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
  clientQuery.mockResolvedValue({ rowCount: 1, rows: [] })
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
    it('retorna membros com mascaramento aplicado (dirigente)', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm1', name: 'Ana', role: 'dirigente' },
      ]) // papel do ator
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

    it('devolve 403 para o militante (sem acesso à localização)', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm1', name: 'Ana', role: 'militante' },
      ]) // papel do ator

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await getMapMembersHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(403)
      expect(body.code).toBe('forbidden')
    })

    it('filtra por cidade', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm1', name: 'Ana', role: 'dirigente' },
      ]) // papel do ator
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        url: 'http://localhost/api/members/map?city=Rio%20de%20Janeiro',
      })
      await getMapMembersHandler(ctx)

      expect(vi.mocked(query).mock.calls[1][1]).toContain('Rio de Janeiro')
    })
  })

  describe('GET /members/:memberId', () => {
    it('retorna o perfil público', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm1', name: 'Ana', role: 'dirigente' },
      ]) // papel do visualizador
      vi.mocked(query).mockResolvedValueOnce([memberRow()])
      vi.mocked(query).mockResolvedValueOnce([]) // interesses

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { memberId: 'm1' },
      })
      const res = await getMemberHandler(ctx)
      const body = (await res.json()) as {
        id: string
        email: string | undefined
        avatarUrl?: string
        bio?: string
        contact?: string
      }

      expect(res.status).toBe(200)
      expect(body.id).toBe('m1')
      // Perfil público não deve expor email
      expect(body.email).toBeUndefined()
      // Opcionais vazios são OMITIDOS (nunca `null`): o `memberProfileSchema`
      // do front (`z.string().optional()`) rejeitaria `null`.
      expect(body.avatarUrl).toBeUndefined()
      expect(body.bio).toBeUndefined()
      expect(body.contact).toBeUndefined()
    })

    it('inclui avatarUrl, bio e contact quando existem', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm1', name: 'Ana', role: 'dirigente' },
      ]) // papel do visualizador
      vi.mocked(query).mockResolvedValueOnce([
        memberRow({
          avatar_url: 'https://exemplo.com/foto.png',
          bio: 'Bio da Ana.',
          contact: '@ana',
        }),
      ])
      vi.mocked(query).mockResolvedValueOnce([]) // interesses

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { memberId: 'm1' },
      })
      const res = await getMemberHandler(ctx)
      const body = (await res.json()) as {
        avatarUrl?: string
        bio?: string
        contact?: string
      }

      expect(res.status).toBe(200)
      expect(body.avatarUrl).toBe('https://exemplo.com/foto.png')
      expect(body.bio).toBe('Bio da Ana.')
      expect(body.contact).toBe('@ana')
    })

    it('retorna 404 quando não encontrado', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm1', name: 'Ana', role: 'dirigente' },
      ]) // papel do visualizador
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

    it('hierarquia — militante NÃO recebe mapPrecision (perfil reduzido)', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm2', name: 'Bruno', role: 'militante' },
      ]) // papel do visualizador
      vi.mocked(query).mockResolvedValueOnce([memberRow()])
      vi.mocked(query).mockResolvedValueOnce([]) // interesses

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m2') },
        params: { memberId: 'm1' },
      })
      const res = await getMemberHandler(ctx)
      const body = (await res.json()) as { mapPrecision?: string }

      expect(res.status).toBe(200)
      expect(body.mapPrecision).toBeUndefined()
    })

    it('hierarquia — dirigente recebe mapPrecision (perfil completo)', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm2', name: 'Bruno', role: 'dirigente' },
      ]) // papel do visualizador
      vi.mocked(query).mockResolvedValueOnce([memberRow()])
      vi.mocked(query).mockResolvedValueOnce([]) // interesses

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m2') },
        params: { memberId: 'm1' },
      })
      const res = await getMemberHandler(ctx)
      const body = (await res.json()) as { mapPrecision?: string }

      expect(res.status).toBe(200)
      expect(body.mapPrecision).toBe('district')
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

    it('F2 — salva os interesses (DELETE+INSERT) e devolve o membro com eles', async () => {
      vi.mocked(query).mockResolvedValueOnce([]) // UPDATE
      vi.mocked(query).mockResolvedValueOnce([memberRow()]) // SELECT após UPDATE
      vi.mocked(query).mockResolvedValueOnce([
        { member_id: 'm1', area_slug: 'cultura' },
        { member_id: 'm1', area_slug: 'juventude' },
      ]) // SELECT de member_interests

      const ctx = makeContext({
        method: 'PUT',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: {
          name: 'Ana Souza',
          city: 'Rio de Janeiro',
          state: 'RJ',
          map_precision: 'exact',
          interests: ['cultura', 'juventude', 'cultura'],
        },
      })
      const res = await updateMyProfileHandler(ctx)
      const body = (await res.json()) as { interests?: string[] }

      expect(res.status).toBe(200)
      expect(body.interests).toEqual(['cultura', 'juventude'])

      // Troca total: um DELETE + um INSERT por área (duplicado descartado).
      const deletes = clientQuery.mock.calls.filter((call) =>
        String(call[0]).includes('DELETE FROM member_interests'),
      )
      const inserts = clientQuery.mock.calls.filter((call) =>
        String(call[0]).includes('INSERT INTO member_interests'),
      )
      expect(deletes).toHaveLength(1)
      expect(inserts).toHaveLength(2)
    })

    it('F2 — retorna 400 para slug de área desconhecido', async () => {
      const ctx = makeContext({
        method: 'PUT',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: {
          name: 'Ana Souza',
          city: 'Rio de Janeiro',
          state: 'RJ',
          map_precision: 'exact',
          interests: ['futebol'],
        },
      })
      const res = await updateMyProfileHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })
  })

  // ── B7.4 — perfil e direitos LGPD ────────────────────────────────────────────

  describe('POST /members/me/avatar', () => {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgo='

    it('grava a mídia e devolve a URL pública no lugar do data URL (C1)', async () => {
      clientQuery
        .mockResolvedValueOnce({ rows: [{ avatar_url: null }] }) // avatar anterior
        .mockResolvedValueOnce({ rows: [] }) // INSERT INTO media
        .mockResolvedValueOnce({ rows: [memberRow({ avatar_url: 'http://localhost/api/media/x' })] })

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/avatar',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { fileName: 'avatar.png', contentType: 'image/png', data: dataUrl },
      })
      const res = await uploadMyAvatarHandler(ctx)
      const body = (await res.json()) as { avatarUrl?: string }

      expect(res.status).toBe(200)

      const [select, insert, update] = clientQuery.mock.calls
      expect(select?.[0]).toContain('SELECT avatar_url FROM members')
      expect(insert?.[0]).toContain('INSERT INTO media')
      expect(update?.[0]).toContain('avatar_url = $1')

      // A URL gravada na `media` é pública e aponta para o arquivo novo; a resposta
      // devolve o `avatar_url` da linha gravada. Os bytes são o base64 decodificado.
      const insertParams = insert?.[1] as unknown[]
      expect(insertParams[4]).toMatch(/^http:\/\/localhost\/api\/media\/[0-9a-f]{64}$/)
      expect(body.avatarUrl).toBe('http://localhost/api/media/x')
      expect(Buffer.from(insertParams[6] as Uint8Array).toString('base64')).toBe('iVBORw0KGgo=')
    })

    it('remove a mídia do avatar anterior ao trocar (C1)', async () => {
      const anterior = `http://localhost/api/media/${'a'.repeat(64)}`
      clientQuery
        .mockResolvedValueOnce({ rows: [{ avatar_url: anterior }] }) // avatar anterior
        .mockResolvedValueOnce({ rows: [] }) // DELETE da mídia anterior
        .mockResolvedValueOnce({ rows: [] }) // INSERT INTO media
        .mockResolvedValueOnce({ rows: [memberRow({ avatar_url: 'http://localhost/api/media/x' })] })

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/avatar',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { fileName: 'avatar.png', contentType: 'image/png', data: dataUrl },
      })
      const res = await uploadMyAvatarHandler(ctx)
      expect(res.status).toBe(200)

      const [select, remove] = clientQuery.mock.calls
      expect(select?.[0]).toContain('SELECT avatar_url FROM members')
      expect(remove?.[0]).toContain('DELETE FROM media')
      expect(remove?.[1]).toEqual(['a'.repeat(64), 'm1'])
    })

    it('retorna 401 sem token', async () => {
      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/avatar',
        body: { fileName: 'a.png', contentType: 'image/png', data: dataUrl },
      })
      const res = await uploadMyAvatarHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })

    it('retorna 400 sem o nome do arquivo', async () => {
      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/avatar',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { contentType: 'image/png', data: dataUrl },
      })
      const res = await uploadMyAvatarHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })

    it('retorna 400 quando o contentType não é imagem', async () => {
      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/avatar',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { fileName: 'avatar.txt', contentType: 'text/plain', data: dataUrl },
      })
      const res = await uploadMyAvatarHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })

    it('retorna 400 quando o data não é data URL base64', async () => {
      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/avatar',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { fileName: 'avatar.png', contentType: 'image/png', data: 'abc' },
      })
      const res = await uploadMyAvatarHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })

    it('retorna 413 acima de 5 MB sem tocar no banco', async () => {
      const huge = 'data:image/png;base64,' + 'A'.repeat(7 * 1024 * 1024)
      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/avatar',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { fileName: 'avatar.png', contentType: 'image/png', data: huge },
      })
      const res = await uploadMyAvatarHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(413)
      expect(body.code).toBe('payload_too_large')
      expect(query).not.toHaveBeenCalled()
    })

    it('retorna 404 quando o membro não existe', async () => {
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/avatar',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { fileName: 'avatar.png', contentType: 'image/png', data: dataUrl },
      })
      const res = await uploadMyAvatarHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(404)
      expect(body.code).toBe('member_not_found')
    })
  })

  describe('DELETE /members/me/avatar', () => {
    it('remove o avatar e retorna o membro', async () => {
      vi.mocked(query).mockResolvedValueOnce([memberRow({ avatar_url: null })])

      const ctx = makeContext({
        method: 'DELETE',
        url: 'http://localhost/api/members/me/avatar',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await deleteMyAvatarHandler(ctx)
      const body = (await res.json()) as { avatarUrl?: string }

      expect(res.status).toBe(200)
      expect(body.avatarUrl).toBeUndefined()
      expect(vi.mocked(query).mock.calls[0]?.[0]).toContain('avatar_url = NULL')
    })

    it('retorna 401 sem token', async () => {
      const ctx = makeContext({
        method: 'DELETE',
        url: 'http://localhost/api/members/me/avatar',
      })
      const res = await deleteMyAvatarHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })

    it('retorna 404 quando o membro não existe', async () => {
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'DELETE',
        url: 'http://localhost/api/members/me/avatar',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await deleteMyAvatarHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(404)
      expect(body.code).toBe('member_not_found')
    })
  })

  describe('POST /members/me/password', () => {
    it('troca a senha e registra na auditoria', async () => {
      const storedHash = await hashPassword('senha-atual-1')
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm1', name: 'Ana Silva', password_hash: storedHash },
      ])

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/password',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { currentPassword: 'senha-atual-1', password: 'nova-senha-123' },
      })
      const res = await changeMyPasswordHandler(ctx)

      expect(res.status).toBe(204)

      const texts = clientQuery.mock.calls.map((call) => String(call[0]))
      expect(texts[0]).toContain('UPDATE members')
      expect(texts[0]).toContain('password_hash = $1')
      const audit = clientQuery.mock.calls.find((call) =>
        String(call[0]).includes('INSERT INTO audit_log'),
      )
      expect(audit?.[1]).toContain('member.password.change')
      expect(audit?.[1]).toContain('m1')
    })

    it('retorna 401 quando a senha atual não confere', async () => {
      const storedHash = await hashPassword('outra-senha-1')
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm1', name: 'Ana Silva', password_hash: storedHash },
      ])

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/password',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { currentPassword: 'senha-diferente', password: 'nova-senha-123' },
      })
      const res = await changeMyPasswordHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('invalid_current_password')
      expect(clientQuery).not.toHaveBeenCalled()
    })

    it('retorna 401 quando a conta não tem senha definida', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm1', name: 'Ana Silva', password_hash: null },
      ])

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/password',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { currentPassword: 'qualquer', password: 'nova-senha-123' },
      })
      const res = await changeMyPasswordHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('invalid_current_password')
    })

    it('retorna 400 quando a nova senha tem menos de 8 caracteres', async () => {
      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/password',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { currentPassword: 'senha-atual-1', password: 'curta' },
      })
      const res = await changeMyPasswordHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
      expect(query).not.toHaveBeenCalled()
    })

    it('retorna 400 sem a senha atual', async () => {
      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/password',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { password: 'nova-senha-123' },
      })
      const res = await changeMyPasswordHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })

    it('retorna 401 sem token', async () => {
      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/password',
        body: { currentPassword: 'x', password: 'nova-senha-123' },
      })
      const res = await changeMyPasswordHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })

    it('retorna 404 quando o membro não existe', async () => {
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/members/me/password',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { currentPassword: 'senha-atual-1', password: 'nova-senha-123' },
      })
      const res = await changeMyPasswordHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(404)
      expect(body.code).toBe('member_not_found')
    })
  })

  describe('GET /members/me/export', () => {
    function exportRowStubs(): void {
      vi.mocked(query).mockResolvedValueOnce([memberRow()]) // membro
      vi.mocked(query).mockResolvedValueOnce([
        {
          id: 'p1',
          author_id_snapshot: 'm1',
          content: 'Publicação da Ana',
          status: 'published',
          likes_count: 2,
          reports_count: 0,
          edited_at: null,
          created_at: new Date('2026-01-01T10:00:00Z'),
          updated_at: new Date('2026-01-01T10:00:00Z'),
        },
      ]) // posts
      vi.mocked(query).mockResolvedValueOnce([]) // fotos
      vi.mocked(query).mockResolvedValueOnce([]) // comentários
      vi.mocked(query).mockResolvedValueOnce([]) // curtidas do observador
      vi.mocked(query).mockResolvedValueOnce([
        {
          id: 'ev1',
          title: 'Assembleia',
          description: 'Assembleia geral',
          address: 'Rua A, 100',
          city: 'São Paulo',
          state: 'SP',
          lat: -23.55,
          lng: -46.63,
          starts_at: new Date('2026-02-01T18:00:00Z'),
          ends_at: null,
          created_at: new Date('2026-01-01T10:00:00Z'),
          updated_at: new Date('2026-01-01T10:00:00Z'),
          capacity: 50,
          base_rsvp_count: 0,
          public_token: 'token-publico-123',
          check_in_code: '1234',
          organizer_id: 'm1',
          category: 'assembleia',
          image_url: null,
          timezone: 'America/Sao_Paulo',
          recurrence: null,
          status: 'scheduled',
        },
      ]) // eventos organizados
      vi.mocked(query).mockResolvedValueOnce([]) // contagens de RSVP
      vi.mocked(query).mockResolvedValueOnce([]) // contagens de RSVP público
      vi.mocked(query).mockResolvedValueOnce([]) // contagens da fila (C2.3)
      vi.mocked(query).mockResolvedValueOnce([]) // RSVP do observador
      vi.mocked(query).mockResolvedValueOnce([
        {
          id: 'r1',
          event_id: 'ev1',
          member_id: 'm1',
          status: 'confirmed',
          created_at: new Date('2026-01-02T10:00:00Z'),
          updated_at: new Date('2026-01-02T10:00:00Z'),
          cancelled_at: null,
          checked_in_at: null,
        },
      ]) // rsvps
      vi.mocked(query).mockResolvedValueOnce([engagementRow()]) // engajamento
    }

    it('devolve o pacote completo de dados do titular', async () => {
      exportRowStubs()

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/members/me/export',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await exportMyDataHandler(ctx)
      const body = (await res.json()) as {
        generatedAt: string
        member: { id: string; email?: string }
        posts: { id: string; authorId: string; likes: number }[]
        events: { id: string; organizerId?: string; rsvpCount: number }[]
        rsvps: { id: string; eventId: string; status: string }[]
        engagement: { id: string; type: string }[]
      }

      expect(res.status).toBe(200)
      expect(Date.parse(body.generatedAt)).not.toBeNaN()
      expect(body.member.id).toBe('m1')
      expect(body.member.email).toBe('ana@exemplo.com')
      expect(body.posts).toHaveLength(1)
      expect(body.posts[0]).toMatchObject({ id: 'p1', authorId: 'm1', likes: 2 })
      expect(body.events).toHaveLength(1)
      expect(body.events[0]).toMatchObject({ id: 'ev1', organizerId: 'm1', rsvpCount: 0 })
      expect(body.rsvps).toHaveLength(1)
      expect(body.rsvps[0]).toMatchObject({ id: 'r1', eventId: 'ev1', status: 'confirmed' })
      expect(body.engagement).toHaveLength(1)
      expect(body.engagement[0]).toMatchObject({ id: 'eng1', type: 'check-in' })
    })

    it('retorna 401 sem token', async () => {
      const ctx = makeContext({ method: 'GET', url: 'http://localhost/api/members/me/export' })
      const res = await exportMyDataHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })

    it('retorna 404 quando o membro não existe', async () => {
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/members/me/export',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await exportMyDataHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(404)
      expect(body.code).toBe('member_not_found')
    })
  })

  describe('GET /members/me/notification-preferences', () => {
    it('retorna as preferências gravadas', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { push_enabled: true, updated_at: new Date('2026-11-20T12:00:00Z') },
      ])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/members/me/notification-preferences',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await getNotificationPreferencesHandler(ctx)
      const body = (await res.json()) as { pushEnabled: boolean; updatedAt: string }

      expect(res.status).toBe(200)
      expect(body.pushEnabled).toBe(true)
      expect(body.updatedAt).toBe('2026-11-20T12:00:00.000Z')
    })

    it('retorna o default desligado quando não há linha', async () => {
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/members/me/notification-preferences',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await getNotificationPreferencesHandler(ctx)
      const body = (await res.json()) as { pushEnabled: boolean; updatedAt: string }

      expect(res.status).toBe(200)
      expect(body.pushEnabled).toBe(false)
      expect(Date.parse(body.updatedAt)).not.toBeNaN()
    })

    it('retorna 401 sem token', async () => {
      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/members/me/notification-preferences',
      })
      const res = await getNotificationPreferencesHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })
  })

  describe('PUT /members/me/notification-preferences', () => {
    it('grava as preferências e devolve a linha atualizada', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { push_enabled: false, updated_at: new Date('2026-12-06T10:00:00Z') },
      ])

      const ctx = makeContext({
        method: 'PUT',
        url: 'http://localhost/api/members/me/notification-preferences',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { pushEnabled: false },
      })
      const res = await updateNotificationPreferencesHandler(ctx)
      const body = (await res.json()) as { pushEnabled: boolean; updatedAt: string }

      expect(res.status).toBe(200)
      expect(body.pushEnabled).toBe(false)
      expect(body.updatedAt).toBe('2026-12-06T10:00:00.000Z')
      const sql = vi.mocked(query).mock.calls[0]?.[0] ?? ''
      expect(sql).toContain('ON CONFLICT (member_id)')
      expect(vi.mocked(query).mock.calls[0]?.[1]).toEqual(['m1', false, expect.any(String)])
    })

    it('retorna 400 quando pushEnabled não é booleano', async () => {
      const ctx = makeContext({
        method: 'PUT',
        url: 'http://localhost/api/members/me/notification-preferences',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: { pushEnabled: 'sim' },
      })
      const res = await updateNotificationPreferencesHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
      expect(query).not.toHaveBeenCalled()
    })

    it('retorna 400 sem corpo', async () => {
      const ctx = makeContext({
        method: 'PUT',
        url: 'http://localhost/api/members/me/notification-preferences',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await updateNotificationPreferencesHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })

    it('retorna 401 sem token', async () => {
      const ctx = makeContext({
        method: 'PUT',
        url: 'http://localhost/api/members/me/notification-preferences',
        body: { pushEnabled: true },
      })
      const res = await updateNotificationPreferencesHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })
  })

  describe('DELETE /members/me', () => {
    it('anonimiza a conta, revoga sessões e audita', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm1', name: 'Ana Silva', email: 'ana@exemplo.com' },
      ])

      const ctx = makeContext({
        method: 'DELETE',
        url: 'http://localhost/api/members/me',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await deleteMyAccountHandler(ctx)

      expect(res.status).toBe(204)

      const texts = clientQuery.mock.calls.map((call) => String(call[0]))
      const memberUpdate = clientQuery.mock.calls.find((call) =>
        String(call[0]).includes('UPDATE members'),
      )
      // E-mail vira o sentinela do schema e a conta sai do diretório.
      expect(memberUpdate?.[1]).toContain('deleted+m1@anon.invalid')
      expect(String(memberUpdate?.[0])).toContain('Conta excluída')
      expect(texts.some((text) => text.includes('UPDATE refresh_sessions'))).toBe(true)
      expect(texts.some((text) => text.includes('DELETE FROM push_subscriptions'))).toBe(true)
      expect(texts.some((text) => text.includes('DELETE FROM engagement_events'))).toBe(true)
      // Conteúdo publicado é anonimizado: sai do feed e perde o autor.
      expect(texts.some((text) => text.includes("status = 'removed'"))).toBe(true)
      expect(texts.some((text) => text.includes('author_id = NULL'))).toBe(true)
      const audit = clientQuery.mock.calls.find((call) =>
        String(call[0]).includes('INSERT INTO audit_log'),
      )
      expect(audit?.[1]).toContain('member.delete')
      expect(audit?.[1]).toContain('Ana Silva')
    })

    it('retorna 401 sem token', async () => {
      const ctx = makeContext({ method: 'DELETE', url: 'http://localhost/api/members/me' })
      const res = await deleteMyAccountHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })

    it('retorna 404 quando o membro não existe', async () => {
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'DELETE',
        url: 'http://localhost/api/members/me',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await deleteMyAccountHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(404)
      expect(body.code).toBe('member_not_found')
    })

    it('retorna 503 sem banco configurado', async () => {
      vi.mocked(getPool).mockReturnValue(null)

      const ctx = makeContext({
        method: 'DELETE',
        url: 'http://localhost/api/members/me',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await deleteMyAccountHandler(ctx)

      expect(res.status).toBe(503)
      expect(query).not.toHaveBeenCalled()
    })
  })
})
