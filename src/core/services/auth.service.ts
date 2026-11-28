import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { memberSchema, sessionSchema } from '@/core/schemas'
import type { LoginInput, Session } from '@/core/types/domain'
import { loadMockDb } from '@/mocks/loadMockDb'

export async function login(input: LoginInput): Promise<Session> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(250)
    return mockDb.login(input.email, input.password)
  }
  const { data } = await apiClient.post('/auth/login', input)
  return sessionSchema.parse(data)
}

export async function logout(): Promise<void> {
  if (appConfig.useMocks) {
    await delay(80)
    return
  }
  await apiClient.post('/auth/logout')
}

export async function fetchProfile(memberId: string): Promise<Session['member']> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(80)
    const member = mockDb.getMember(memberId)
    if (!member) throw new Error('Sessão expirada')
    return member
  }
  const { data } = await apiClient.get('/auth/me')
  return memberSchema.parse(data)
}

/** Cadastro de novo militante (P1-07). */
export async function register(input: {
  name: string
  email: string
  password: string
  consent: boolean
}): Promise<Session> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(280)
    return mockDb.register(input)
  }
  const { data } = await apiClient.post('/auth/register', input)
  return sessionSchema.parse(data)
}

/**
 * Solicita a recuperação de senha.
 * A resposta é neutra: não revela se o e-mail está cadastrado.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(220)
    mockDb.requestPasswordReset(email)
    return
  }
  await apiClient.post('/auth/password-reset', { email })
}

/** Define a nova senha usando o token de uso único. */
export async function resetPassword(token: string, password: string): Promise<void> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(240)
    mockDb.resetPassword(token)
    return
  }
  await apiClient.post('/auth/password-reset/confirm', { token, password })
}

/** Confirma o e-mail do cadastro. */
export async function verifyEmail(token: string): Promise<void> {
  if (appConfig.useMocks) {
    await delay(200)
    return
  }
  await apiClient.post('/auth/verify-email', { token })
}
