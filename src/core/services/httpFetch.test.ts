import { afterEach, describe, expect, it, vi } from 'vitest'
import { httpFetch, joinUrl, serializeParams } from '@/core/services/httpFetch'

function jsonResponse(status: number, data: unknown = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('httpFetch', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('une base e caminho preservando o prefixo da API', () => {
    expect(joinUrl('http://localhost:8080/api', '/posts')).toBe('http://localhost:8080/api/posts')
    expect(joinUrl('http://localhost:8080/api/', 'posts')).toBe('http://localhost:8080/api/posts')
    expect(joinUrl('http://localhost:8080/api', 'https://cdn.test/x')).toBe('https://cdn.test/x')
  })

  it('serializa a query ignorando valores nulos', () => {
    expect(serializeParams({ page: 1, q: undefined, city: null, active: false })).toBe(
      'page=1&active=false',
    )
    expect(serializeParams(undefined)).toBe('')
    expect(serializeParams({ tag: ['a', 'b'] })).toBe('tag%5B%5D=a&tag%5B%5D=b')
  })

  it('devolve o corpo JSON e o status da resposta', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(201, { id: 'p1' })))

    const result = await httpFetch({
      url: '/posts',
      baseUrl: 'http://localhost:8080/api',
      method: 'POST',
      body: { content: 'Olá' },
    })

    expect(result.status).toBe(201)
    expect(result.data).toEqual({ id: 'p1' })
    expect(result.headers['content-type']).toContain('application/json')
  })

  it('usa o texto puro quando a resposta não é JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response('texto', { status: 200, headers: { 'Content-Type': 'text/plain' } }),
      ),
    )

    const result = await httpFetch({ url: '/export', method: 'GET' })

    expect(result.data).toBe('texto')
  })

  it('converte status de erro em HttpError com a resposta do servidor', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(409, { message: 'Conflito' })))

    await expect(httpFetch({ url: '/posts', method: 'POST' })).rejects.toMatchObject({
      isHttpError: true,
      code: 'ERR_BAD_REQUEST',
      response: { status: 409, data: { message: 'Conflito' } },
    })
  })

  it('marca erros de servidor com código próprio', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(503)))

    await expect(httpFetch({ url: '/posts', method: 'GET' })).rejects.toMatchObject({
      code: 'ERR_BAD_RESPONSE',
      response: { status: 503 },
    })
  })

  it('converte falha de rede em HttpError sem resposta', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )

    await expect(httpFetch({ url: '/posts', method: 'GET' })).rejects.toMatchObject({
      isHttpError: true,
      code: 'ERR_NETWORK',
      response: undefined,
    })
  })

  it('interrompe a requisição no timeout', async () => {
    vi.useFakeTimers()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => {
              reject(new DOMException('aborted', 'AbortError'))
            })
          }),
      ),
    )

    const pending = httpFetch({ url: '/posts', method: 'GET', timeoutMs: 50 })
    const assertion = expect(pending).rejects.toMatchObject({ code: 'ECONNABORTED' })
    await vi.advanceTimersByTimeAsync(60)
    await assertion
  })

  it('propaga o cancelamento feito pelo chamador', async () => {
    const controller = new AbortController()
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => {
              reject(new DOMException('aborted', 'AbortError'))
            })
          }),
      ),
    )

    const pending = httpFetch({ url: '/posts', method: 'GET', signal: controller.signal })
    const assertion = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort()
    await assertion
  })
})
