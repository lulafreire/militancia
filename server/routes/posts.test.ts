// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { listPostsHandler } from './posts.js'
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

function makeContext(
  overrides: {
    url?: string
    headers?: Record<string, string>
  } = {},
): RouteContext {
  const url = new URL(overrides.url ?? 'http://localhost/api/posts')
  const headers = new Headers(overrides.headers ?? {})
  const request = new Request(url.toString(), { method: 'GET', headers })
  return {
    request,
    url,
    path: url.pathname.replace(/^\/api/, ''),
    params: {},
    body: undefined,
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

function postRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'p1',
    author_id_snapshot: 'm1',
    content: 'Chamada para a assembleia',
    status: 'published',
    likes_count: 3,
    reports_count: 0,
    edited_at: null,
    created_at: new Date('2026-01-01T10:00:00Z'),
    updated_at: new Date('2026-01-01T10:00:00Z'),
    ...overrides,
  }
}

describe('GET /posts', () => {
  it('retorna 200 com os itens e a paginação', async () => {
    vi.mocked(query).mockResolvedValueOnce([{ count: '1' }])
    vi.mocked(query).mockResolvedValueOnce([postRow()])
    vi.mocked(query).mockResolvedValueOnce([]) // imagens
    vi.mocked(query).mockResolvedValueOnce([]) // comentários
    vi.mocked(query).mockResolvedValueOnce([]) // curtidas do observador

    const ctx = makeContext({ headers: { authorization: 'Bearer ' + token('m1') } })
    const res = await listPostsHandler(ctx)
    const body = (await res.json()) as {
      items: {
        id: string
        authorId: string
        content: string
        likes: number
        likedByMe: boolean
        comments: unknown[]
        status: string
      }[]
      pagination: { page: number; pageSize: number; total: number; totalPages: number }
    }

    expect(res.status).toBe(200)
    expect(body.items).toHaveLength(1)
    expect(body.items[0].id).toBe('p1')
    expect(body.items[0].likes).toBe(3)
    expect(body.items[0].likedByMe).toBe(false)
    expect(body.items[0].comments).toEqual([])
    expect(body.pagination).toEqual({ page: 1, pageSize: 8, total: 1, totalPages: 1 })
  })

  it('retorna 401 sem token', async () => {
    const ctx = makeContext()
    const res = await listPostsHandler(ctx)
    const body = (await res.json()) as { code: string }

    expect(res.status).toBe(401)
    expect(body.code).toBe('missing_access_token')
  })

  it('ignora as publicações removidas na contagem e na listagem', async () => {
    vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])

    const ctx = makeContext({ headers: { authorization: 'Bearer ' + token('m1') } })
    await listPostsHandler(ctx)

    expect(vi.mocked(query).mock.calls[0][0]).toContain("status = 'published'")
    expect(vi.mocked(query).mock.calls[1][0]).toContain("status = 'published'")
  })

  it('monta as fotos, os comentários e a curtida do observador', async () => {
    vi.mocked(query).mockResolvedValueOnce([{ count: '1' }])
    vi.mocked(query).mockResolvedValueOnce([postRow()])
    vi.mocked(query).mockResolvedValueOnce([
      { post_id: 'p1', url: 'https://exemplo.org/a.jpg' },
      { post_id: 'p1', url: 'https://exemplo.org/b.jpg' },
    ])
    vi.mocked(query).mockResolvedValueOnce([
      {
        id: 'c1',
        post_id: 'p1',
        author_id_snapshot: 'm2',
        content: 'Vamos lá',
        created_at: new Date('2026-01-01T11:00:00Z'),
      },
    ])
    vi.mocked(query).mockResolvedValueOnce([{ post_id: 'p1' }])

    const ctx = makeContext({ headers: { authorization: 'Bearer ' + token('m1') } })
    const res = await listPostsHandler(ctx)
    const body = (await res.json()) as {
      items: {
        imageUrls?: string[]
        likedByMe: boolean
        comments: { id: string; authorId: string; content: string; createdAt: string }[]
      }[]
    }

    expect(body.items[0].imageUrls).toEqual([
      'https://exemplo.org/a.jpg',
      'https://exemplo.org/b.jpg',
    ])
    expect(body.items[0].likedByMe).toBe(true)
    expect(body.items[0].comments[0]).toEqual({
      id: 'c1',
      authorId: 'm2',
      content: 'Vamos lá',
      createdAt: '2026-01-01T11:00:00.000Z',
    })
  })

  it('omite as chaves opcionais quando não há foto, edição ou comentário', async () => {
    vi.mocked(query).mockResolvedValueOnce([{ count: '1' }])
    vi.mocked(query).mockResolvedValueOnce([postRow()])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])

    const ctx = makeContext({ headers: { authorization: 'Bearer ' + token('m1') } })
    const res = await listPostsHandler(ctx)
    const body = (await res.json()) as { items: Record<string, unknown>[] }

    expect(body.items[0].imageUrls).toBeUndefined()
    expect(body.items[0].editedAt).toBeUndefined()
  })

  it('expõe a data de edição quando a publicação foi editada', async () => {
    vi.mocked(query).mockResolvedValueOnce([{ count: '1' }])
    vi.mocked(query).mockResolvedValueOnce([
      postRow({ edited_at: new Date('2026-01-02T10:00:00Z') }),
    ])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])

    const ctx = makeContext({ headers: { authorization: 'Bearer ' + token('m1') } })
    const res = await listPostsHandler(ctx)
    const body = (await res.json()) as { items: { editedAt?: string }[] }

    expect(body.items[0].editedAt).toBe('2026-01-02T10:00:00.000Z')
  })

  it('limita o tamanho da página a 50', async () => {
    vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])

    const ctx = makeContext({
      url: 'http://localhost/api/posts?pageSize=500',
      headers: { authorization: 'Bearer ' + token('m1') },
    })
    const res = await listPostsHandler(ctx)
    const body = (await res.json()) as { pagination: { pageSize: number } }

    expect(body.pagination.pageSize).toBe(50)
  })

  it('não faz consulta de lote quando a página está vazia', async () => {
    vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
    vi.mocked(query).mockResolvedValueOnce([])

    const ctx = makeContext({ headers: { authorization: 'Bearer ' + token('m1') } })
    const res = await listPostsHandler(ctx)
    const body = (await res.json()) as { items: unknown[] }

    expect(res.status).toBe(200)
    expect(body.items).toEqual([])
    expect(vi.mocked(query)).toHaveBeenCalledTimes(2)
  })
})
