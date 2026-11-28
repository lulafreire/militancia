import { describe, expect, it } from 'vitest'
import { loadMockDb } from '@/mocks/loadMockDb'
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

describe('admin.service — modo mock', () => {
  it('retorna o resumo administrativo', async () => {
    const summary = await fetchAdminSummary()

    expect(summary.totalMembers).toBe(20)
    expect(summary.totalPosts).toBeGreaterThan(0)
    expect(summary.topMilitants.length).toBeGreaterThan(0)
    expect(summary.membersByLevel.length).toBeGreaterThan(0)
  })

  it('retorna o histórico de engajamento do membro', async () => {
    const history = await fetchEngagementHistory('m1')

    expect(history.length).toBeGreaterThan(0)
    expect(history.every((event) => event.memberId === 'm1')).toBe(true)
  })

  it('lista os militantes paginados', async () => {
    const page = await fetchAdminMembers({ page: 1, pageSize: 5 })

    expect(page.items).toHaveLength(5)
    expect(page.pagination).toEqual({ page: 1, pageSize: 5, total: 20, totalPages: 4 })
    expect('email' in page.items[0]).toBe(false)
  })

  it('filtra os militantes por nome, e-mail e cidade', async () => {
    const all = await fetchAdminMembers({ pageSize: 20 })
    const first = all.items[0]

    const byName = await fetchAdminMembers({ q: first.name })
    const byCity = await fetchAdminMembers({ q: first.city })

    expect(byName.items.some((member) => member.id === first.id)).toBe(true)
    expect(byCity.items.some((member) => member.id === first.id)).toBe(true)
    expect(byCity.items.every((member) => member.city === first.city)).toBe(true)
  })

  it('filtra os militantes por papel', async () => {
    const admins = await fetchAdminMembers({ role: 'admin' })

    expect(admins.items.length).toBeGreaterThan(0)
    expect(admins.items.every((member) => member.role === 'admin')).toBe(true)
  })

  it('ignora a busca em branco e devolve a primeira página', async () => {
    const page = await fetchAdminMembers({ q: '   ' })

    expect(page.pagination.total).toBe(20)
    expect(page.items).toHaveLength(20)
  })

  it('altera o papel do militante no banco em memória', async () => {
    const updated = await updateMemberRole('m2', 'coordenador')

    expect(updated.role).toBe('coordenador')
    expect(updated.id).toBe('m2')

    const mockDb = await loadMockDb()
    expect(mockDb.getMember('m2')?.role).toBe('coordenador')
  })

  it('lista as denúncias registradas', async () => {
    const mockDb = await loadMockDb()
    mockDb.reportContent({
      targetType: 'post',
      targetId: 'p1',
      reporterId: 'm3',
      reason: 'spam',
      details: 'Publicação com propaganda',
    })

    const reports = await fetchContentReports()

    expect(reports.length).toBeGreaterThan(0)
    expect(reports[0].reason).toBe('spam')
  })

  it('resolve a denúncia registrada', async () => {
    const mockDb = await loadMockDb()
    const report = mockDb.reportContent({
      targetType: 'comment',
      targetId: 'c1',
      reporterId: 'm4',
      reason: 'other',
    })

    const resolved = await resolveContentReport(report.id, 'resolved')

    expect(resolved.status).toBe('resolved')
    expect(resolved.resolvedBy).toBe('admin')
  })

  it('falha ao resolver uma denúncia inexistente', async () => {
    await expect(resolveContentReport('report-inexistente', 'dismissed')).rejects.toThrow(
      'Denúncia não encontrada',
    )
  })

  it('remove e restaura a publicação moderada', async () => {
    await moderatePost('p1', 'remove')

    const mockDb = await loadMockDb()
    expect(mockDb.listPosts('m1').some((post) => post.id === 'p1')).toBe(false)

    await moderatePost('p1', 'restore')
    expect(mockDb.listPosts('m1').some((post) => post.id === 'p1')).toBe(true)
  })

  it('falha ao moderar uma publicação inexistente', async () => {
    await expect(moderatePost('post-inexistente', 'remove')).rejects.toThrow(
      'Publicação não encontrada',
    )
  })

  it('retorna as métricas do período informado', async () => {
    const metrics = await fetchAdminMetrics('2020-01-01T00:00:00.000Z', '2030-01-01T00:00:00.000Z')

    expect(metrics.from).toBe('2020-01-01T00:00:00.000Z')
    expect(metrics.to).toBe('2030-01-01T00:00:00.000Z')
    expect(metrics.rsvpByDay.length).toBeGreaterThan(0)
    expect(metrics.memberGrowth.length).toBeGreaterThan(0)
    expect(metrics.postsByDay.length).toBeGreaterThan(0)
  })

  it('retorna o registro de auditoria das ações administrativas', async () => {
    await moderatePost('p2', 'remove')

    const entries = await fetchAuditLog()

    expect(entries.length).toBeGreaterThan(0)
    expect(entries.some((entry) => entry.action === 'post.remove')).toBe(true)
    expect(entries.some((entry) => entry.action === 'member.role.update')).toBe(true)
  })
})
