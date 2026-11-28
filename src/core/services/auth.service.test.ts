import { describe, expect, it } from 'vitest'
import { fetchProfile, login, logout } from '@/core/services/auth.service'

describe('auth.service — modo mock', () => {
  it('autentica uma conta demo', async () => {
    const session = await login({
      email: 'ana.souza@militancia.org',
      password: 'demo123',
    })

    expect(session.token).toBeTruthy()
    expect(session.member.email).toBe('ana.souza@militancia.org')
  })

  it('busca o perfil da sessão mockada', async () => {
    const member = await fetchProfile('m1')

    expect(member.id).toBe('m1')
    expect(member.role).toBe('coordenador')
  })

  it('rejeita perfil inexistente', async () => {
    await expect(fetchProfile('inexistente')).rejects.toThrow('Sessão expirada')
  })

  it('encerra a sessão mockada sem erro', async () => {
    await expect(logout()).resolves.toBeUndefined()
  })
})
