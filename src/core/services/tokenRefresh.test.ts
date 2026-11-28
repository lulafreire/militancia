import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  httpFetch: vi.fn(),
}))

// A renovação usa a camada HTTP crua (sem o interceptor de 401 do apiClient).
vi.mock('@/core/services/httpFetch', () => ({ httpFetch: mocks.httpFetch }))

vi.mock('@/core/config/appConfig', () => ({
  appConfig: { useMocks: false, apiBaseUrl: 'http://localhost:8080/api' },
}))

import { useAuthStore } from '@/core/stores/auth.store'
import type { Member } from '@/core/types/domain'
import { refreshAccessToken } from './tokenRefresh'

const member: Member = {
  id: 'member-1',
  name: 'Ana Souza',
  email: 'ana.souza@militancia.org',
  role: 'coordenador',
  city: 'Recife',
  state: 'PE',
  lat: -8.0476,
  lng: -34.877,
  mapPrecision: 'district',
  engagementPoints: 120,
  bio: '',
  joinedAt: '2021-05-30T12:00:00.000Z',
  onboardingCompleted: true,
}

describe('tokenRefresh', () => {
  beforeEach(() => {
    mocks.httpFetch.mockReset()
    useAuthStore.getState().clear()
    localStorage.clear()
  })

  it('não renova sem sessão ativa', async () => {
    await expect(refreshAccessToken()).resolves.toBeNull()
    expect(mocks.httpFetch).not.toHaveBeenCalled()
  })

  it('renova o token e atualiza a sessão', async () => {
    mocks.httpFetch.mockResolvedValue({ data: { token: 'token-novo', member } })
    useAuthStore.getState().setSession({ token: 'token-antigo', member })

    const token = await refreshAccessToken()

    expect(token).toBe('token-novo')
    expect(useAuthStore.getState().token).toBe('token-novo')
    expect(mocks.httpFetch).toHaveBeenCalledWith(
      expect.objectContaining({ url: '/auth/refresh', method: 'POST' }),
    )
  })

  it('devolve null quando a resposta não é uma sessão válida', async () => {
    mocks.httpFetch.mockResolvedValue({ data: { token: 'token-novo' } })
    useAuthStore.getState().setSession({ token: 'token-antigo', member })

    await expect(refreshAccessToken()).resolves.toBeNull()
    expect(useAuthStore.getState().token).toBe('token-antigo')
  })

  it('devolve null quando a requisição falha', async () => {
    mocks.httpFetch.mockRejectedValue(new Error('offline'))
    useAuthStore.getState().setSession({ token: 'token-antigo', member })

    await expect(refreshAccessToken()).resolves.toBeNull()
    expect(useAuthStore.getState().token).toBe('token-antigo')
  })
})
