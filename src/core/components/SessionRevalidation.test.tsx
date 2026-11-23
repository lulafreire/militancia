import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AxiosError, type AxiosResponse } from 'axios'
import { SessionRevalidation } from '@/core/components/SessionRevalidation'
import { fetchProfile } from '@/core/services/auth.service'
import { useAuthStore } from '@/core/stores/auth.store'
import { membersSeed } from '@/mocks/data/members'

vi.mock('@/core/services/auth.service', () => ({
  fetchProfile: vi.fn(),
}))

const member = membersSeed[0]

function unauthorizedError(): AxiosError {
  const response = { status: 401, data: {}, headers: {} } as unknown as AxiosResponse
  return new AxiosError('unauthorized', 'ERR_BAD_REQUEST', undefined, undefined, response)
}

describe('SessionRevalidation', () => {
  beforeEach(() => {
    useAuthStore.getState().clear()
    localStorage.clear()
    vi.mocked(fetchProfile).mockReset()
  })

  afterEach(() => {
    cleanup()
    useAuthStore.getState().clear()
  })

  it('atualiza o militante quando a sessão é válida', async () => {
    vi.mocked(fetchProfile).mockResolvedValue({ ...member, city: 'Campinas' })
    useAuthStore.getState().setSession({ token: 'token-1', member })

    render(<SessionRevalidation />)

    await waitFor(() => expect(useAuthStore.getState().member?.city).toBe('Campinas'))
    expect(useAuthStore.getState().isValidating).toBe(false)
    expect(useAuthStore.getState().sessionExpired).toBe(false)
  })

  it('encerra a sessão quando /auth/me responde 401', async () => {
    vi.mocked(fetchProfile).mockRejectedValue(unauthorizedError())
    useAuthStore.getState().setSession({ token: 'token-1', member })

    render(<SessionRevalidation />)

    await waitFor(() => expect(useAuthStore.getState().sessionExpired).toBe(true))
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
  })

  it('mantém a sessão quando o erro é de rede', async () => {
    vi.mocked(fetchProfile).mockRejectedValue(new AxiosError('sem rede', 'ERR_NETWORK'))
    useAuthStore.getState().setSession({ token: 'token-1', member })

    render(<SessionRevalidation />)

    await waitFor(() => expect(useAuthStore.getState().isValidating).toBe(false))
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().sessionExpired).toBe(false)
  })

  it('não revalida quando não há sessão', async () => {
    render(<SessionRevalidation />)

    await waitFor(() => expect(fetchProfile).not.toHaveBeenCalled())
  })
})
