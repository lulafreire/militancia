import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { memberSchema, sessionSchema } from '@/core/schemas'
import type { LoginInput, Session } from '@/core/types/domain'
import { mockDb } from '@/mocks/db'

export async function login(input: LoginInput): Promise<Session> {
  if (appConfig.useMocks) {
    await delay(250)
    return mockDb.login(input.email)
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
    await delay(80)
    const member = mockDb.getMember(memberId)
    if (!member) throw new Error('Sessão expirada')
    return member
  }
  const { data } = await apiClient.get('/auth/me')
  return memberSchema.parse(data)
}
