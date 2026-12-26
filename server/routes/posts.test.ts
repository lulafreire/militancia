// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  createCommentHandler,
  createPostHandler,
  deletePostHandler,
  likePostHandler,
  listPostsHandler,
  reportPostHandler,
  updatePostHandler,
} from './posts.js'
import { createAccessToken } from '../lib/auth.js'
import { query } from '../lib/db.js'
import { sendPushToMember } from '../lib/push.js'
import { notify } from '../lib/notifications.js'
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

// O envio de push é externo (rede) — sempre dublê nos testes de rota.
vi.mock('../lib/notifications.js', () => ({
  notify: vi.fn(),
}))
vi.mock('../lib/push.js', () => ({
  sendPushToMember: vi.fn(),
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
  const url = new URL(overrides.url ?? 'http://localhost/api/posts')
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

  it('sem `q`, o SQL não tem filtro de busca', async () => {
    vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])

    const ctx = makeContext({ headers: { authorization: 'Bearer ' + token('m1') } })
    await listPostsHandler(ctx)

    for (const [sql] of vi.mocked(query).mock.calls) {
      expect(String(sql)).not.toContain('ILIKE')
    }
    // COUNT e SELECT recebem apenas os parâmetros de paginação.
    expect(vi.mocked(query).mock.calls[0][1]).toEqual([])
    expect(vi.mocked(query).mock.calls[1][1]).toEqual([8, 0])
  })

  it('com `q`, filtra pelo conteúdo com ILIKE na contagem e na listagem', async () => {
    vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])

    const ctx = makeContext({
      url: 'http://localhost/api/posts?q=' + encodeURIComponent('caravana lula'),
      headers: { authorization: 'Bearer ' + token('m1') },
    })
    const res = await listPostsHandler(ctx)
    expect(res.status).toBe(200)

    // COUNT: o padrão ILIKE é $1 (único parâmetro).
    const [sqlCount, paramsCount] = vi.mocked(query).mock.calls[0]
    expect(String(sqlCount)).toContain('AND content ILIKE $1')
    expect(paramsCount).toEqual(['%caravana lula%'])

    // SELECT: ILIKE $1 no WHERE e paginação em $2/$3 — sem SQL inválido.
    const [sqlLista, paramsLista] = vi.mocked(query).mock.calls[1]
    expect(String(sqlLista)).toContain('AND content ILIKE $1')
    expect(String(sqlLista)).toContain('LIMIT $2 OFFSET $3')
    expect(String(sqlLista)).not.toMatch(/OFFSET \$\d+,/)
    expect(paramsLista).toEqual(['%caravana lula%', 8, 0])
  })

  it('escapa os curingas do LIKE (% e _) no termo buscado', async () => {
    vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])

    const ctx = makeContext({
      url: 'http://localhost/api/posts?q=' + encodeURIComponent('100% _pronto'),
      headers: { authorization: 'Bearer ' + token('m1') },
    })
    await listPostsHandler(ctx)

    expect(vi.mocked(query).mock.calls[0][1]).toEqual(['%100\\% \\_pronto%'])
  })

  it('q com espaços nas bordas é aparado; vazio equivale a sem busca', async () => {
    vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])
    vi.mocked(query).mockResolvedValueOnce([])

    const ctx = makeContext({
      url: 'http://localhost/api/posts?q=' + encodeURIComponent('   '),
      headers: { authorization: 'Bearer ' + token('m1') },
    })
    await listPostsHandler(ctx)

    expect(String(vi.mocked(query).mock.calls[0][0])).not.toContain('ILIKE')
  })

  it('q acima de 100 caracteres responde 400', async () => {
    const ctx = makeContext({
      url: 'http://localhost/api/posts?q=' + encodeURIComponent('a'.repeat(101)),
      headers: { authorization: 'Bearer ' + token('m1') },
    })
    const res = await listPostsHandler(ctx)
    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toMatchObject({ code: 'validation_error' })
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

/** Instruções gravadas pela transação (na ordem em que foram executadas). */
function writtenSql(): string[] {
  return clientQuery.mock.calls.map((call) => String(call[0]))
}

/** Valores gravados pela instrução cujo SQL contém o trecho informado. */
function writtenValues(fragment: string): unknown[] {
  const call = clientQuery.mock.calls.find((entry) => String(entry[0]).includes(fragment))
  return (call?.[1] ?? []) as unknown[]
}

/** Prepara as consultas de recarga da publicação (findPost + fotos + comentários + curtidas). */
function mockReloadPost(overrides: Record<string, unknown> = {}): void {
  vi.mocked(query).mockResolvedValueOnce([postRow(overrides)])
  vi.mocked(query).mockResolvedValueOnce([])
  vi.mocked(query).mockResolvedValueOnce([])
  vi.mocked(query).mockResolvedValueOnce([])
}

describe('POST /posts', () => {
  it('cria a publicação e devolve 201 com o post criado', async () => {
    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      body: { content: 'Chamada para a assembleia' },
    })
    const res = await createPostHandler(ctx)
    const body = (await res.json()) as {
      id: string
      authorId: string
      content: string
      likes: number
      likedByMe: boolean
      comments: unknown[]
      status: string
      reportsCount: number
      createdAt: string
    }

    expect(res.status).toBe(201)
    expect(body.authorId).toBe('m1')
    expect(body.content).toBe('Chamada para a assembleia')
    expect(body.likes).toBe(0)
    expect(body.likedByMe).toBe(false)
    expect(body.comments).toEqual([])
    expect(body.status).toBe('published')
    expect(body.reportsCount).toBe(0)
    expect(body.id).toBeTruthy()
  })

  it('grava as fotos e o engajamento na mesma transação', async () => {
    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      body: {
        content: 'Chamada',
        imageUrls: ['https://exemplo.org/a.jpg', 'https://exemplo.org/b.jpg'],
      },
    })
    const res = await createPostHandler(ctx)
    const body = (await res.json()) as { imageUrls: string[] }

    expect(res.status).toBe(201)
    expect(body.imageUrls).toEqual(['https://exemplo.org/a.jpg', 'https://exemplo.org/b.jpg'])

    const sql = writtenSql().join('\n')
    expect(sql).toContain('INSERT INTO posts')
    expect(sql).toContain('INSERT INTO post_images')
    expect(sql).toContain('INSERT INTO engagement_events')
    expect(sql).toContain('UPDATE members')
    expect(writtenValues('INSERT INTO engagement_events')[2]).toBe('post')
    expect(writtenValues('UPDATE members')[0]).toBe(3)
  })

  it('recusa publicação sem texto e sem foto', async () => {
    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      body: { content: '   ' },
    })
    const res = await createPostHandler(ctx)
    const body = (await res.json()) as { code: string }

    expect(res.status).toBe(400)
    expect(body.code).toBe('validation_error')
    expect(clientQuery).not.toHaveBeenCalled()
  })

  it('recusa mais de 4 fotos', async () => {
    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      body: {
        content: 'Chamada',
        imageUrls: [1, 2, 3, 4, 5].map((n) => `https://exemplo.org/${n}.jpg`),
      },
    })
    const res = await createPostHandler(ctx)

    expect(res.status).toBe(400)
    expect(clientQuery).not.toHaveBeenCalled()
  })

  it('devolve 401 sem token', async () => {
    const ctx = makeContext({ method: 'POST', body: { content: 'Chamada' } })
    const res = await createPostHandler(ctx)
    const body = (await res.json()) as { code: string }

    expect(res.status).toBe(401)
    expect(body.code).toBe('missing_access_token')
  })
})

describe('PUT /posts/:postId', () => {
  it('edita o texto e marca a publicação como editada', async () => {
    vi.mocked(query).mockResolvedValueOnce([postRow()]) // findPost
    mockReloadPost({ content: 'Texto novo', edited_at: new Date('2026-01-03T10:00:00Z') })

    const ctx = makeContext({
      method: 'PUT',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p1' },
      body: { content: 'Texto novo' },
    })
    const res = await updatePostHandler(ctx)
    const body = (await res.json()) as { content: string; editedAt?: string }

    expect(res.status).toBe(200)
    expect(body.content).toBe('Texto novo')
    expect(body.editedAt).toBe('2026-01-03T10:00:00.000Z')
    expect(writtenSql().join('\n')).toContain('UPDATE posts')
  })

  it('devolve 403 quando a publicação é de outra pessoa', async () => {
    vi.mocked(query).mockResolvedValueOnce([postRow({ author_id_snapshot: 'm9' })])

    const ctx = makeContext({
      method: 'PUT',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p1' },
      body: { content: 'Texto novo' },
    })
    const res = await updatePostHandler(ctx)
    const body = (await res.json()) as { code: string }

    expect(res.status).toBe(403)
    expect(body.code).toBe('not_post_author')
    expect(clientQuery).not.toHaveBeenCalled()
  })

  it('devolve 404 quando a publicação não existe', async () => {
    vi.mocked(query).mockResolvedValueOnce([])

    const ctx = makeContext({
      method: 'PUT',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p9' },
      body: { content: 'Texto novo' },
    })
    const res = await updatePostHandler(ctx)
    const body = (await res.json()) as { code: string }

    expect(res.status).toBe(404)
    expect(body.code).toBe('post_not_found')
  })

  it('troca as fotos sem apagar o texto', async () => {
    vi.mocked(query).mockResolvedValueOnce([postRow()])
    mockReloadPost()

    const ctx = makeContext({
      method: 'PUT',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p1' },
      body: { imageUrls: ['https://exemplo.org/nova.jpg'] },
    })
    const res = await updatePostHandler(ctx)

    expect(res.status).toBe(200)
    const sql = writtenSql().join('\n')
    expect(sql).toContain('DELETE FROM post_images')
    expect(sql).toContain('INSERT INTO post_images')
    expect(sql).not.toContain('SET content =')
  })
})

describe('DELETE /posts/:postId', () => {
  it('remove a publicação em transação e estorna a pontuação do autor (E5)', async () => {
      clientQuery
        .mockResolvedValueOnce({ rows: [] }) // UPDATE posts (status removed)
        .mockResolvedValueOnce({ rows: [{ quantity: 3 }] }) // estorno do engajamento
        .mockResolvedValueOnce({ rows: [] }) // UPDATE members (pontos)
      vi.mocked(query).mockResolvedValueOnce([postRow()]) // findPost

      const ctx = makeContext({
        method: 'DELETE',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { postId: 'p1' },
      })
      const res = await deletePostHandler(ctx)

      expect(res.status).toBe(204)

      // Na mesma transação: status da publicação + estorno do engajamento.
      const sqls = clientQuery.mock.calls.map(([sql]) => sql as string)
      expect(sqls[0]).toContain("status = 'removed'")
      expect(sqls[1]).toContain('DELETE FROM engagement_events')
      expect(sqls[2]).toContain('engagement_points = GREATEST(0, engagement_points -')
      expect((clientQuery.mock.calls[1][1] as unknown[]).slice(0, 2)).toEqual(['m1', 'p1'])
    })

  it('devolve 403 quando a publicação é de outra pessoa', async () => {
    vi.mocked(query).mockResolvedValueOnce([postRow({ author_id_snapshot: 'm9' })])

    const ctx = makeContext({
      method: 'DELETE',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p1' },
    })
    const res = await deletePostHandler(ctx)

    expect(res.status).toBe(403)
    expect(vi.mocked(query)).toHaveBeenCalledTimes(1)
  })
})

describe('POST /posts/:postId/likes', () => {
  it('curte a publicação e registra o ponto de interação', async () => {
    vi.mocked(query).mockResolvedValueOnce([postRow()]) // findPost
      vi.mocked(query).mockResolvedValueOnce([{ author_id: 'm1', curtidor: 'Ana Souza' }]) // alvo (o próprio curtidor: sem notificação)
    mockReloadPost({ likes_count: 4 })

    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p1' },
    })
    const res = await likePostHandler(ctx)
    const body = (await res.json()) as { likes: number; likedByMe: boolean }

    expect(res.status).toBe(200)
    expect(body.likes).toBe(4)
    const sql = writtenSql().join('\n')
    expect(sql).toContain('INSERT INTO post_likes')
    expect(sql).toContain('likes_count = likes_count + 1')
    expect(writtenValues('INSERT INTO engagement_events')[2]).toBe('interaction')
  })

  it('descurti quando a curtida já existia', async () => {
    // O `INSERT ... ON CONFLICT DO NOTHING` não afeta nenhuma linha: a curtida existe.
    clientQuery.mockResolvedValue({ rowCount: 0, rows: [] })
    vi.mocked(query).mockResolvedValueOnce([postRow()]) // findPost
    mockReloadPost({ likes_count: 2 })

    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p1' },
    })
    const res = await likePostHandler(ctx)
    const body = (await res.json()) as { likes: number }

    expect(res.status).toBe(200)
    expect(body.likes).toBe(2)
    const sql = writtenSql().join('\n')
    expect(sql).toContain('DELETE FROM post_likes')
    expect(sql).toContain('likes_count = GREATEST(0, likes_count - 1)')
    expect(writtenValues('INSERT INTO engagement_events')).toEqual([])
  })

  it('devolve 404 quando a publicação não existe', async () => {
    vi.mocked(query).mockResolvedValueOnce([])

    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p9' },
    })
    const res = await likePostHandler(ctx)
    const body = (await res.json()) as { code: string }

    expect(res.status).toBe(404)
    expect(body.code).toBe('post_not_found')
  })
})

describe('POST /posts/:postId/comments', () => {
  it('comenta a publicação e devolve o post atualizado', async () => {
    vi.mocked(query).mockResolvedValueOnce([postRow()]) // findPost
    vi.mocked(query).mockResolvedValueOnce([{ author_id: 'm1', comentarista: 'Ana Silva' }]) // alvo do push (o próprio autor: sem push)
    vi.mocked(query).mockResolvedValueOnce([postRow()]) // reload
    vi.mocked(query).mockResolvedValueOnce([]) // imagens
    vi.mocked(query).mockResolvedValueOnce([
      {
        id: 'c9',
        post_id: 'p1',
        author_id_snapshot: 'm1',
        content: 'Vamos lá',
        created_at: new Date('2026-01-01T12:00:00Z'),
      },
    ])
    vi.mocked(query).mockResolvedValueOnce([]) // curtidas

    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p1' },
      body: { content: 'Vamos lá' },
    })
    const res = await createCommentHandler(ctx)
    const body = (await res.json()) as { comments: { id: string; content: string }[] }

    expect(res.status).toBe(200)
    expect(body.comments).toHaveLength(1)
    expect(body.comments[0].content).toBe('Vamos lá')
    const sql = writtenSql().join('\n')
    expect(sql).toContain('INSERT INTO post_comments')
    expect(writtenValues('INSERT INTO engagement_events')[2]).toBe('interaction')
  })

  it('recusa comentário vazio', async () => {
    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p1' },
      body: { content: '   ' },
    })
    const res = await createCommentHandler(ctx)

    expect(res.status).toBe(400)
    expect(clientQuery).not.toHaveBeenCalled()
  })

  it('avisa o autor por Web Push quando outro membro comenta (C3)', async () => {
    vi.mocked(query).mockResolvedValueOnce([postRow()]) // findPost
    vi.mocked(query).mockResolvedValueOnce([{ author_id: 'm2', comentarista: 'Bruno Costa' }]) // alvo
    vi.mocked(query).mockResolvedValueOnce([postRow()]) // reload
    vi.mocked(query).mockResolvedValueOnce([]) // imagens
    vi.mocked(query).mockResolvedValueOnce([
      {
        id: 'c10',
        post_id: 'p1',
        author_id_snapshot: 'm1',
        content: 'Bora!',
        created_at: new Date('2026-01-01T13:00:00Z'),
      },
    ])
    vi.mocked(query).mockResolvedValueOnce([]) // curtidas

    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p1' },
      body: { content: 'Bora!' },
    })
    const res = await createCommentHandler(ctx)
    expect(res.status).toBe(200)

    expect(vi.mocked(sendPushToMember)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(sendPushToMember)).toHaveBeenCalledWith(
      'm2',
      expect.objectContaining({ tag: 'comentario', body: expect.stringContaining('Bruno Costa') }),
    )
  })

  it('grava a notificação de comentário para o autor (F5)', async () => {
    vi.mocked(query).mockResolvedValueOnce([postRow()]) // findPost
    vi.mocked(query).mockResolvedValueOnce([{ author_id: 'm2', comentarista: 'Bruno Costa' }]) // alvo
    vi.mocked(query).mockResolvedValueOnce([postRow()]) // reload
    vi.mocked(query).mockResolvedValueOnce([]) // imagens
    vi.mocked(query).mockResolvedValueOnce([
      {
        id: 'c11',
        post_id: 'p1',
        author_id_snapshot: 'm1',
        content: 'Comentário F5.',
        created_at: new Date('2026-12-13T14:00:00Z'),
      },
    ])
    vi.mocked(query).mockResolvedValueOnce([]) // curtidas

    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p1' },
      body: { content: 'Comentário F5.' },
    })
    const res = await createCommentHandler(ctx)
    expect(res.status).toBe(200)

    expect(notify).toHaveBeenCalledTimes(1)
    expect(notify).toHaveBeenCalledWith(
      'm2',
      expect.objectContaining({ type: 'comentario', url: '/feed' }),
    )
  })
})

describe('POST /posts/:postId/reports', () => {
  it('registra a denúncia e devolve 201', async () => {
    vi.mocked(query).mockResolvedValueOnce([postRow()]) // findPost

    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p1' },
      body: { reason: 'spam', details: 'Vírus em massa' },
    })
    const res = await reportPostHandler(ctx)
    const body = (await res.json()) as {
      id: string
      targetType: string
      targetId: string
      reporterId: string
      reason: string
      details: string
      status: string
    }

    expect(res.status).toBe(201)
    expect(body.targetType).toBe('post')
    expect(body.targetId).toBe('p1')
    expect(body.reporterId).toBe('m1')
    expect(body.reason).toBe('spam')
    expect(body.details).toBe('Vírus em massa')
    expect(body.status).toBe('open')

    const sql = writtenSql().join('\n')
    expect(sql).toContain('INSERT INTO content_reports')
    expect(sql).toContain('reports_count = reports_count + 1')
  })

  it('recusa motivo inválido', async () => {
    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p1' },
      body: { reason: 'porque' },
    })
    const res = await reportPostHandler(ctx)

    expect(res.status).toBe(400)
    expect(clientQuery).not.toHaveBeenCalled()
  })

  it('devolve 404 quando a publicação não existe', async () => {
    vi.mocked(query).mockResolvedValueOnce([])

    const ctx = makeContext({
      method: 'POST',
      headers: { authorization: 'Bearer ' + token('m1') },
      params: { postId: 'p9' },
      body: { reason: 'spam' },
    })
    const res = await reportPostHandler(ctx)

    expect(res.status).toBe(404)
  })
})
