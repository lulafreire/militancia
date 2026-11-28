import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delay: vi.fn(async () => undefined),
}))

vi.mock('@/core/services/api.client', () => ({
  apiClient: { get: mocks.get, post: mocks.post, patch: mocks.patch },
  delay: mocks.delay,
}))

vi.mock('@/core/config/appConfig', () => ({
  appConfig: { useMocks: false },
}))

import {
  fetchAdminMembers,
  fetchAdminMetrics,
  fetchAdminSummary,
  fetchAuditLog,
  fetchContentReports,
  fetchEngagementHistory,
  moderatePost,
  resolveContentReport,
  updateMemberRole,
} from './admin.service'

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

const memberSummary = {
  id: 'member-1',
  name: 'Ana Souza',
  role: 'coordenador',
  city: 'Recife',
  state: 'PE',
  mapPrecision: 'district',
  engagementPoints: 120,
}

const report = {
  id: 'report-1',
  targetType: 'post',
  targetId: 'post-1',
  reporterId: 'member-2',
  reason: 'spam',
  status: 'open',
  createdAt: '2026-11-20T12:00:00.000Z',
}

const auditEntry = {
  id: 'audit-1',
  actorId: 'admin-1',
  actorName: 'Elisa Rocha',
  action: 'member.role_updated',
  targetType: 'member',
  targetId: 'member-2',
  createdAt: '2026-11-20T12:00:00.000Z',
}

describe('admin.service — caminho da API real', () => {
  beforeEach(() => {
    mocks.get.mockReset()
    mocks.post.mockReset()
    mocks.patch.mockReset()
  })

  it('busca o resumo administrativo em GET /admin/summary', async () => {
    mocks.get.mockResolvedValue({
      data: {
        totalMembers: 20,
        totalPosts: 12,
        totalEvents: 4,
        totalRsvps: 8,
        topMilitants: [{ member, points: 120, level: 'prata' }],
        postsByAuthor: [{ name: 'Ana Souza', posts: 3 }],
        membersByLevel: [{ level: 'Prata', count: 2, color: '#9C27B0' }],
      },
    })

    const summary = await fetchAdminSummary()

    expect(mocks.get).toHaveBeenCalledWith('/admin/summary')
    expect(summary.totalMembers).toBe(20)
    expect(summary.topMilitants[0].member.name).toBe('Ana Souza')
  })

  it('busca o histórico de engajamento em GET /members/me/engagement', async () => {
    mocks.get.mockResolvedValue({
      data: [
        {
          id: 'eng-1',
          memberId: 'member-1',
          type: 'post',
          occurredAt: '2026-11-20T12:00:00.000Z',
        },
      ],
    })

    const history = await fetchEngagementHistory('member-1')

    expect(mocks.get).toHaveBeenCalledWith('/members/me/engagement')
    expect(history).toHaveLength(1)
  })

  it('lista os militantes com paginação e filtros em GET /admin/members', async () => {
    mocks.get.mockResolvedValue({
      data: {
        items: [memberSummary],
        pagination: { page: 2, pageSize: 10, total: 11, totalPages: 2 },
      },
    })

    const page = await fetchAdminMembers({ page: 2, pageSize: 10, q: '  Ana ', role: 'coordenador' })

    expect(mocks.get).toHaveBeenCalledWith('/admin/members', {
      params: { page: 2, pageSize: 10, q: 'Ana', role: 'coordenador' },
    })
    expect(page.items[0].name).toBe('Ana Souza')
    expect(page.pagination.totalPages).toBe(2)
  })

  it('usa a paginação padrão ao listar os militantes', async () => {
    mocks.get.mockResolvedValue({
      data: {
        items: [],
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
      },
    })

    await fetchAdminMembers()

    expect(mocks.get).toHaveBeenCalledWith('/admin/members', {
      params: { page: 1, pageSize: 20 },
    })
  })

  it('altera o papel do militante em PATCH /admin/members/:id/role', async () => {
    mocks.patch.mockResolvedValue({ data: { ...memberSummary, role: 'admin' } })

    const updated = await updateMemberRole('member-1', 'admin')

    expect(mocks.patch).toHaveBeenCalledWith('/admin/members/member-1/role', { role: 'admin' })
    expect(updated.role).toBe('admin')
  })

  it('lista as denúncias em GET /admin/reports', async () => {
    mocks.get.mockResolvedValue({ data: [report] })

    const reports = await fetchContentReports()

    expect(mocks.get).toHaveBeenCalledWith('/admin/reports')
    expect(reports[0].id).toBe('report-1')
  })

  it('resolve a denúncia em PATCH /admin/reports/:id', async () => {
    mocks.patch.mockResolvedValue({ data: { ...report, status: 'resolved' } })

    const resolved = await resolveContentReport('report-1', 'resolved')

    expect(mocks.patch).toHaveBeenCalledWith('/admin/reports/report-1', { status: 'resolved' })
    expect(resolved.status).toBe('resolved')
  })

  it('modera a publicação em POST /admin/posts/:id/moderation', async () => {
    mocks.post.mockResolvedValue({ data: undefined })

    await moderatePost('post-1', 'remove')

    expect(mocks.post).toHaveBeenCalledWith('/admin/posts/post-1/moderation', { action: 'remove' })
  })

  it('busca as métricas do período em GET /admin/metrics', async () => {
    mocks.get.mockResolvedValue({
      data: {
        from: '2026-10-01T00:00:00.000Z',
        to: '2026-11-01T00:00:00.000Z',
        rsvpByDay: [{ date: '2026-10-01', count: 3 }],
        memberGrowth: [{ date: '2026-10-01', count: 1 }],
        postsByDay: [{ date: '2026-10-01', count: 2 }],
      },
    })

    const metrics = await fetchAdminMetrics('2026-10-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z')

    expect(mocks.get).toHaveBeenCalledWith('/admin/metrics', {
      params: { from: '2026-10-01T00:00:00.000Z', to: '2026-11-01T00:00:00.000Z' },
    })
    expect(metrics.rsvpByDay[0].count).toBe(3)
  })

  it('busca o registro de auditoria em GET /admin/audit', async () => {
    mocks.get.mockResolvedValue({ data: [auditEntry] })

    const entries = await fetchAuditLog()

    expect(mocks.get).toHaveBeenCalledWith('/admin/audit')
    expect(entries[0].action).toBe('member.role_updated')
  })

  it('rejeita payloads inválidos devolvidos pelo backend', async () => {
    mocks.get.mockResolvedValue({ data: { items: [], pagination: { page: 0 } } })

    await expect(fetchAdminMembers()).rejects.toBeTruthy()
  })
})
