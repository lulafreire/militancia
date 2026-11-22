import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { memberSchema } from '@/core/schemas'
import type { Member, OnboardingInput } from '@/core/types/domain'
import { mockDb } from '@/mocks/db'

export async function updateProfile(memberId: string, input: OnboardingInput): Promise<Member> {
  if (appConfig.useMocks) {
    await delay(240)
    return mockDb.updateProfile(memberId, input)
  }
  const { data } = await apiClient.put('/members/me', input)
  return memberSchema.parse(data)
}
