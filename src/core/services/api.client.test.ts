import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { apiClient } from '@/core/services/api.client'
import { refreshAccessToken } from '@/core/services/tokenRefresh'
import { useAuthStore } from '@/core/stores/auth.store'
import { membersSeed } from '@/mocks/data/members'

vi.mock('@/core/services/tokenRefresh', () => ({
  refreshAccessToken: vi.fn(),
}))

const member = membersSeed[0]
const originalAdapter = apiClient.defaults.adapter

function unauthorized(config: InternalAxiosRequestConfig): AxiosError {
  const response = { status: 401, data: {}, headers: {}, config } as unknown as AxiosResponse
  return new AxiosError('unauthorized', 'ERR_BAD_REQUEST', config, undefined, response)
}

function serverError(config: InternalAxiosRequestConfig): AxiosError {
  const response = { status: 500, data: {}, headers: {}, config } as unknown as AxiosResponse
  return new AxiosError('server error', 'ERR_BAD_RESPONSE', config, undefined, response)
}

describe('api.client (interceptor de 401)', () => {
  beforeEach(() => {
    useAuthStore.getState().clear()
    localStorage.clear()
    vi.mocked(refreshAccessToken).mockReset()
  })

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter
  })

  it('encerra a sessão quando o refresh falha', async () => {
    apiClient.defaults.adapter = vi.fn(async (config) => {
      throw unauthorized(config)
    })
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
    apiClient.defaults.adapter = vi.fn(async (config) => {
      calls += 1
      if (calls === 1) throw unauthorized(config)
      return { status: 200, data: { ok: true }, headers: {}, config } as AxiosResponse
    })
    vi.mocked(refreshAccessToken).mockResolvedValue('token-novo')
    useAuthStore.getState().setSession({ token: 'token-1', member })

    const response = await apiClient.get('/posts')

    expect(calls).toBe(2)
    expect(response.data).toEqual({ ok: true })
    expect(useAuthStore.getState().sessionExpired).toBe(false)
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
  })

  it('não renova nem encerra a sessão em falha de login', async () => {
    apiClient.defaults.adapter = vi.fn(async (config) => {
      throw unauthorized(config)
    })
    vi.mocked(refreshAccessToken).mockResolvedValue(null)

    await expect(apiClient.post('/auth/login', {})).rejects.toBeTruthy()

    expect(refreshAccessToken).not.toHaveBeenCalled()
    expect(useAuthStore.getState().sessionExpired).toBe(false)
  })

  it('mantém a sessão em erros que não são de autenticação', async () => {
    apiClient.defaults.adapter = vi.fn(async (config) => {
      throw serverError(config)
    })
    useAuthStore.getState().setSession({ token: 'token-1', member })

    await expect(apiClient.get('/posts')).rejects.toBeTruthy()

    expect(refreshAccessToken).not.toHaveBeenCalled()
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().sessionExpired).toBe(false)
  })
})
