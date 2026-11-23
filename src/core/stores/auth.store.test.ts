import { beforeEach, describe, expect, it } from 'vitest'
import { useAuthStore } from '@/core/stores/auth.store'
import { membersSeed } from '@/mocks/data/members'

const member = membersSeed[0]

describe('auth.store (sessão)', () => {
  beforeEach(() => {
    useAuthStore.getState().clear()
    localStorage.clear()
  })

  it('expire() encerra a sessão e sinaliza expiração', () => {
    useAuthStore.getState().setSession({ token: 'token-1', member })

    useAuthStore.getState().expire()

    const state = useAuthStore.getState()
    expect(state.token).toBeNull()
    expect(state.member).toBeNull()
    expect(state.isAuthenticated).toBe(false)
    expect(state.sessionExpired).toBe(true)
  })

  it('setSession() volta a marcar a sessão como ativa', () => {
    useAuthStore.getState().expire()
    useAuthStore.getState().setSession({ token: 'token-2', member })

    const state = useAuthStore.getState()
    expect(state.isAuthenticated).toBe(true)
    expect(state.sessionExpired).toBe(false)
    expect(state.token).toBe('token-2')
  })

  it('clear() remove o sinal de expiração', () => {
    useAuthStore.getState().expire()
    useAuthStore.getState().clear()
    expect(useAuthStore.getState().sessionExpired).toBe(false)
  })

  it('updateMember() mantém os demais campos da sessão', () => {
    useAuthStore.getState().setSession({ token: 'token-3', member })
    useAuthStore.getState().updateMember({ city: 'Campinas' })

    const state = useAuthStore.getState()
    expect(state.member?.city).toBe('Campinas')
    expect(state.member?.name).toBe(member.name)
    expect(state.token).toBe('token-3')
  })
})
