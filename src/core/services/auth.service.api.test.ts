import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  delay: vi.fn(async () => undefined),
}))

vi.mock('@/core/services/api.client', () => ({
  apiClient: { get: mocks.get, post: mocks.post },
  delay: mocks.delay,
}))

vi.mock('@/core/config/appConfig', () => ({
  appConfig: { useMocks: false },
}))

import {
  fetchProfile,
  login,
  logout,
  register,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
} from './auth.service'

const member = {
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
  bio: 'Coordenação nacional.',
  joinedAt: '2021-05-30T12:00:00.000Z',
  onboardingCompleted: true,
}

const session = { token: 'token-1', member }

describe('auth.service — caminho da API real', () => {
  beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.post.mockResolvedValue({ data: session })
  })

  it('autentica com POST /auth/login', async () => {
    const result = await login({ email: 'ana.souza@militancia.org', password: 'demo123' })

    expect(mocks.post).toHaveBeenCalledWith('/auth/login', {
      email: 'ana.souza@militancia.org',
      password: 'demo123',
    })
    expect(result.token).toBe('token-1')
  })

  it('encerra a sessão com POST /auth/logout', async () => {
    await logout()

    expect(mocks.post).toHaveBeenCalledWith('/auth/logout')
  })

  it('busca o perfil com GET /auth/me', async () => {
    mocks.get.mockResolvedValue({ data: member })

    const result = await fetchProfile('member-1')

    expect(mocks.get).toHaveBeenCalledWith('/auth/me')
    expect(result.email).toBe('ana.souza@militancia.org')
  })

  it('cadastra com POST /auth/register', async () => {
    await register({ name: 'Ana Souza', email: 'ana@militancia.org', password: 'senha12345', consent: true })

    expect(mocks.post).toHaveBeenCalledWith('/auth/register', {
      name: 'Ana Souza',
      email: 'ana@militancia.org',
      password: 'senha12345',
      consent: true,
    })
  })

  it('solicita a recuperação de senha', async () => {
    await requestPasswordReset('ana@militancia.org')

    expect(mocks.post).toHaveBeenCalledWith('/auth/password-reset', {
      email: 'ana@militancia.org',
    })
  })

  it('confirma a nova senha com o token', async () => {
    await resetPassword('token-de-uso-unico', 'senha12345')

    expect(mocks.post).toHaveBeenCalledWith('/auth/password-reset/confirm', {
      token: 'token-de-uso-unico',
      password: 'senha12345',
    })
  })

  it('confirma o e-mail do cadastro', async () => {
    await verifyEmail('token-de-confirmacao')

    expect(mocks.post).toHaveBeenCalledWith('/auth/verify-email', {
      token: 'token-de-confirmacao',
    })
  })

  it('rejeita sessão inválida devolvida pelo backend', async () => {
    mocks.post.mockResolvedValue({ data: { token: 'token-1' } })

    await expect(
      login({ email: 'ana.souza@militancia.org', password: 'demo123' }),
    ).rejects.toBeTruthy()
  })
})
