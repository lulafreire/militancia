import { z } from 'zod'
import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { memberSchema } from '@/core/schemas'
import type { Member } from '@/core/types/domain'
import { mockDb } from '@/mocks/db'

const memberListSchema = z.array(memberSchema)

export async function fetchDirectoryMembers(): Promise<Member[]> {
  if (appConfig.useMocks) {
    await delay(160)
    return mockDb.listMembers()
  }
  const { data } = await apiClient.get('/members')
  return memberListSchema.parse(data)
}
