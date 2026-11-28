import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '@/core/services/api.client'
import { refreshAccessToken } from '@/core/services/tokenRefresh'
import { useAuthStore } from '@/core/stores/auth.store'
import { membersSeed } from '@/mocks/data/members'

vi.mock('@/core/services/tokenRefresh', () => ({
  refreshAccessToken: vi.fn(),
}))

const member = membersSeed[0]

function jsonResponse(status: number, data: unknown = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('api.client (interceptor de 401)', () => {
  beforeEach(() => {
    useAuthStore.getState().clear()
    localStorage.clear()
    vi.mocked(refreshAccessToken).mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('encerra a sessão quando o refresh falha', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(401)),
    )
    vi.mocked(refreshAccessToken).mockResolvedValue(null)
    useAuthStore.getState().setSession({ token: 'token-1', member })

    await expect(apiClient.get('/posts')).rejects.toBeTruthy()

    const state = useAuthStore.getState()
    expect(state.isAuthenticated).toBe(false)
    expect(state.sessionExpired).toBe(true)
    expect(state.token).toBeNull()
  })

  it('renova a sessão e repete a requisição uma única vez', async () => {
    let calls = 0
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
      calls += 1
      if (calls === 1) return jsonResponse(401)
      return jsonResponse(200, { ok: true })
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.mocked(refreshAccessToken).mockResolvedValue('token-novo')
    useAuthStore.getState().setSession({ token: 'token-1', member })

    const response = await apiClient.get('/posts')

    expect(calls).toBe(2)
    expect(response.data).toEqual({ ok: true })
    expect(useAuthStore.getState().sessionExpired).toBe(false)
    expect(useAuthStore.getState().isAuthenticated).toBe(true)

    const retryInit = fetchMock.mock.calls[1]?.[1] as RequestInit
    const retryHeaders = retryInit.headers as Record<string, string>
    expect(retryHeaders.Authorization).toBe('Bearer token-novo')
  })

  it('não renova nem encerra a sessão em falha de login', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(401)))
    vi.mocked(refreshAccessToken).mockResolvedValue(null)

    await expect(apiClient.post('/auth/login', {})).rejects.toBeTruthy()

    expect(refreshAccessToken).not.toHaveBeenCalled()
    expect(useAuthStore.getState().sessionExpired).toBe(false)
  })

  it('mantém a sessão em erros que não são de autenticação', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(500)))
    useAuthStore.getState().setSession({ token: 'token-1', member })

    await expect(apiClient.get('/posts')).rejects.toBeTruthy()

    expect(refreshAccessToken).not.toHaveBeenCalled()
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().sessionExpired).toBe(false)
  })

  it('serializa a query string e envia o bearer token', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse(200, { items: [] }),
    )
    vi.stubGlobal('fetch', fetchMock)
    useAuthStore.getState().setSession({ token: 'token-1', member })

    await apiClient.get('/posts', { params: { page: 2, pageSize: 20, q: 'saúde' } })

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/api/posts?')
    expect(url).toContain('page=2')
    expect(url).toContain('pageSize=20')
    expect(url).toContain('q=sa%C3%BAde')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer token-1')
    expect(init.credentials).toBe('include')
  })

  it('envia o corpo JSON nas mutações', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
      jsonResponse(200, { ok: true }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await apiClient.post('/posts', { content: 'Olá' })

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/api/posts')
    expect(init.method).toBe('POST')
    expect(init.body).toBe(JSON.stringify({ content: 'Olá' }))
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json')
  })
})
