import { z } from 'zod'
import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { engagementEventSchema, memberSchema } from '@/core/schemas'
import type { AdminSummary, EngagementEvent } from '@/core/types/domain'
import { mockDb } from '@/mocks/db'

const adminSummarySchema = z.object({
  totalMembers: z.number().int(),
  totalPosts: z.number().int(),
  totalEvents: z.number().int(),
  totalRsvps: z.number().int(),
  topMilitants: z.array(
    z.object({
      member: memberSchema,
      points: z.number(),
      level: z.enum(['bronze', 'prata', 'ouro', 'platina', 'lider']),
    }),
  ),
  postsByAuthor: z.array(z.object({ name: z.string(), posts: z.number().int() })),
  membersByLevel: z.array(
    z.object({ level: z.string(), count: z.number().int(), color: z.string() }),
  ),
})

export async function fetchAdminSummary(): Promise<AdminSummary> {
  if (appConfig.useMocks) {
    await delay(220)
    return mockDb.getAdminSummary()
  }
  const { data } = await apiClient.get('/admin/summary')
  return adminSummarySchema.parse(data) as AdminSummary
}

export async function fetchEngagementHistory(memberId: string): Promise<EngagementEvent[]> {
  if (appConfig.useMocks) {
    await delay(120)
    return mockDb.getEngagementHistory(memberId)
  }
  const { data } = await apiClient.get('/members/me/engagement')
  return z.array(engagementEventSchema).parse(data)
}
