import { z } from 'zod'
import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import {
  adminMetricsSchema,
  auditEntrySchema,
  contentReportSchema,
  engagementEventSchema,
  memberSummarySchema,
  paginatedItemsSchema,
} from '@/core/schemas'
import type {
  AdminMetrics,
  AdminSummary,
  AuditEntry,
  ContentReport,
  EngagementEvent,
  MemberRole,
  MemberSummary,
  PaginatedItems,
  ReportStatus,
} from '@/core/types/domain'
import { loadMockDb } from '@/mocks/loadMockDb'

const adminSummarySchema = z.object({
  totalMembers: z.number().int().nonnegative(),
  totalPosts: z.number().int().nonnegative(),
  totalEvents: z.number().int().nonnegative(),
  totalRsvps: z.number().int(),
  topMilitants: z.array(
    z.object({
      member: z.object({
        id: z.string(),
        name: z.string(),
        email: z.string(),
        role: z.enum(['militante', 'coordenador', 'admin']),
        city: z.string(),
        state: z.string(),
        avatarUrl: z.string().optional(),
        lat: z.number(),
        lng: z.number(),
        mapPrecision: z.enum(['exact', 'approx', 'district']),
        engagementPoints: z.number(),
        bio: z.string().optional(),
        joinedAt: z.string(),
        onboardingCompleted: z.boolean(),
      }),
      points: z.number(),
      level: z.enum(['bronze', 'prata', 'ouro', 'platina', 'lider']),
    }),
  ),
  postsByAuthor: z.array(z.object({ name: z.string(), posts: z.number().int() })),
  membersByLevel: z.array(
    z.object({ level: z.string(), count: z.number().int(), color: z.string() }),
  ),
})

const adminMembersPageSchema = paginatedItemsSchema(memberSummarySchema)
const reportListSchema = z.array(contentReportSchema)
const auditListSchema = z.array(auditEntrySchema)

export async function fetchAdminSummary(): Promise<AdminSummary> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(220)
    return mockDb.getAdminSummary()
  }
  const { data } = await apiClient.get('/admin/summary')
  return adminSummarySchema.parse(data) as AdminSummary
}

export async function fetchEngagementHistory(memberId: string): Promise<EngagementEvent[]> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(120)
    return mockDb.getEngagementHistory(memberId)
  }
  const { data } = await apiClient.get('/members/me/engagement')
  return z.array(engagementEventSchema).parse(data)
}

export interface AdminMembersQuery {
  page?: number
  pageSize?: number
  q?: string
  role?: MemberRole
}

/** Lista paginada de militantes para gestão de papéis. */
export async function fetchAdminMembers(
  query: AdminMembersQuery = {},
): Promise<PaginatedItems<MemberSummary>> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(180)
    const page = query.page ?? 1
    const pageSize = query.pageSize ?? 20
    const normalizedQuery = query.q?.trim().toLocaleLowerCase('pt-BR') ?? ''
    const filtered = mockDb.listMembers().filter((member) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        member.name.toLocaleLowerCase('pt-BR').includes(normalizedQuery) ||
        member.email.toLocaleLowerCase('pt-BR').includes(normalizedQuery) ||
        member.city.toLocaleLowerCase('pt-BR').includes(normalizedQuery)
      const matchesRole = !query.role || member.role === query.role
      return matchesQuery && matchesRole
    })
    const start = (page - 1) * pageSize
    return {
      items: filtered.slice(start, start + pageSize).map((member) => ({
        id: member.id,
        name: member.name,
        role: member.role,
        city: member.city,
        state: member.state,
        ...(member.avatarUrl ? { avatarUrl: member.avatarUrl } : {}),
        mapPrecision: member.mapPrecision,
        engagementPoints: member.engagementPoints,
        ...(member.bio ? { bio: member.bio } : {}),
      })),
      pagination: {
        page,
        pageSize,
        total: filtered.length,
        totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
      },
    }
  }
  const { data } = await apiClient.get('/admin/members', {
    params: {
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      ...(query.q?.trim() ? { q: query.q.trim() } : {}),
      ...(query.role ? { role: query.role } : {}),
    },
  })
  return adminMembersPageSchema.parse(data)
}

/** Altera o papel de um militante (auditado). */
export async function updateMemberRole(
  memberId: string,
  role: MemberRole,
): Promise<MemberSummary> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(160)
    const member = mockDb.updateMemberRole('admin', memberId, role)
    return {
      id: member.id,
      name: member.name,
      role: member.role,
      city: member.city,
      state: member.state,
      ...(member.avatarUrl ? { avatarUrl: member.avatarUrl } : {}),
      mapPrecision: member.mapPrecision,
      engagementPoints: member.engagementPoints,
      ...(member.bio ? { bio: member.bio } : {}),
    }
  }
  const { data } = await apiClient.patch(`/admin/members/${memberId}/role`, { role })
  return memberSummarySchema.parse(data)
}

/** Denúncias de conteúdo em aberto (moderação). */
export async function fetchContentReports(): Promise<ContentReport[]> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(160)
    return mockDb.listReports()
  }
  const { data } = await apiClient.get('/admin/reports')
  return reportListSchema.parse(data)
}

/** Resolve (ou descarta) uma denúncia. */
export async function resolveContentReport(
  reportId: string,
  status: Extract<ReportStatus, 'resolved' | 'dismissed'>,
): Promise<ContentReport> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(140)
    return mockDb.resolveReport(reportId, 'admin', status)
  }
  const { data } = await apiClient.patch(`/admin/reports/${reportId}`, { status })
  return contentReportSchema.parse(data)
}

/** Remove ou restaura uma publicação (moderação). */
export async function moderatePost(
  postId: string,
  action: 'remove' | 'restore',
): Promise<void> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(140)
    mockDb.moderatePost(postId, 'admin', action)
    return
  }
  await apiClient.post(`/admin/posts/${postId}/moderation`, { action })
}

/** Métricas temporais (RSVP por dia, crescimento, publicações). */
export async function fetchAdminMetrics(from: string, to: string): Promise<AdminMetrics> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(200)
    return mockDb.getAdminMetrics(from, to)
  }
  const { data } = await apiClient.get('/admin/metrics', { params: { from, to } })
  return adminMetricsSchema.parse(data)
}

/** Registro de auditoria das ações administrativas. */
export async function fetchAuditLog(): Promise<AuditEntry[]> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(140)
    return mockDb.listAuditEntries()
  }
  const { data } = await apiClient.get('/admin/audit')
  return auditListSchema.parse(data)
}
