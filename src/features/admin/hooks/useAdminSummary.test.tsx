import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import {
  adminKeys,
  useAdminMembers,
  useAdminMetrics,
  useAdminSummary,
  useAuditLog,
  useContentReports,
  useModeratePost,
  useResolveContentReport,
  useUpdateMemberRole,
} from './useAdminSummary'

const service = vi.hoisted(() => ({
  fetchAdminSummary: vi.fn(),
  fetchAdminMembers: vi.fn(),
  updateMemberRole: vi.fn(),
  fetchContentReports: vi.fn(),
  resolveContentReport: vi.fn(),
  moderatePost: vi.fn(),
  fetchAdminMetrics: vi.fn(),
  fetchAuditLog: vi.fn(),
}))

vi.mock('../services/admin.service', () => service)

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )

  return { queryClient, invalidate, wrapper }
}

describe('useAdminSummary', () => {
  beforeEach(() => {
    Object.values(service).forEach((fn) => fn.mockReset())
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('busca o resumo administrativo', async () => {
    service.fetchAdminSummary.mockResolvedValue({ totalMembers: 3 })
    const { wrapper } = createWrapper()

    const { result } = renderHook(() => useAdminSummary(), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(service.fetchAdminSummary).toHaveBeenCalledTimes(1)
    expect(result.current.data?.totalMembers).toBe(3)
  })

  it('busca os militantes com o filtro informado', async () => {
    service.fetchAdminMembers.mockResolvedValue({ items: [], pagination: {} })
    const { wrapper } = createWrapper()

    const { result } = renderHook(() => useAdminMembers({ q: 'Elisa', role: 'admin' }), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(service.fetchAdminMembers).toHaveBeenCalledWith({ q: 'Elisa', role: 'admin' })
  })

  it('invalida as listas de admin, diretório e membros ao alterar o papel', async () => {
    service.updateMemberRole.mockResolvedValue({ id: 'member-1' })
    const { invalidate, wrapper } = createWrapper()

    const { result } = renderHook(() => useUpdateMemberRole(), { wrapper })
    await result.current.mutateAsync({ memberId: 'member-1', role: 'coordenador' })

    expect(service.updateMemberRole).toHaveBeenCalledWith('member-1', 'coordenador')
    const invalidated = invalidate.mock.calls.map(([options]) => options?.queryKey)
    expect(invalidated).toContainEqual(adminKeys.all)
    expect(invalidated).toContainEqual(['directory'])
    expect(invalidated).toContainEqual(['members'])
  })

  it('busca as denúncias de conteúdo', async () => {
    service.fetchContentReports.mockResolvedValue([])
    const { wrapper } = createWrapper()

    const { result } = renderHook(() => useContentReports(), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(service.fetchContentReports).toHaveBeenCalledTimes(1)
  })

  it('resolve a denúncia e invalida as consultas do admin', async () => {
    service.resolveContentReport.mockResolvedValue({ id: 'report-1' })
    const { invalidate, wrapper } = createWrapper()

    const { result } = renderHook(() => useResolveContentReport(), { wrapper })
    await result.current.mutateAsync({ reportId: 'report-1', status: 'resolved' })

    expect(service.resolveContentReport).toHaveBeenCalledWith('report-1', 'resolved')
    const invalidated = invalidate.mock.calls.map(([options]) => options?.queryKey)
    expect(invalidated).toContainEqual(adminKeys.reports)
    expect(invalidated).toContainEqual(adminKeys.all)
  })

  it('modera a publicação e invalida o feed e o admin', async () => {
    service.moderatePost.mockResolvedValue(undefined)
    const { invalidate, wrapper } = createWrapper()

    const { result } = renderHook(() => useModeratePost(), { wrapper })
    await result.current.mutateAsync({ postId: 'post-1', action: 'remove' })

    expect(service.moderatePost).toHaveBeenCalledWith('post-1', 'remove')
    const invalidated = invalidate.mock.calls.map(([options]) => options?.queryKey)
    expect(invalidated).toContainEqual(['feed'])
    expect(invalidated).toContainEqual(adminKeys.all)
  })

  it('busca as métricas do período informado', async () => {
    service.fetchAdminMetrics.mockResolvedValue({ rsvpByDay: [], memberGrowth: [], postsByDay: [] })
    const { wrapper } = createWrapper()

    const { result } = renderHook(
      () => useAdminMetrics('2026-10-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z'),
      { wrapper },
    )

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(service.fetchAdminMetrics).toHaveBeenCalledWith(
      '2026-10-01T00:00:00.000Z',
      '2026-11-01T00:00:00.000Z',
    )
  })

  it('não busca as métricas quando a consulta está desabilitada', () => {
    service.fetchAdminMetrics.mockResolvedValue({ rsvpByDay: [], memberGrowth: [], postsByDay: [] })
    const { wrapper } = createWrapper()

    renderHook(
      () => useAdminMetrics('2026-10-01T00:00:00.000Z', '2026-11-01T00:00:00.000Z', false),
      { wrapper },
    )

    expect(service.fetchAdminMetrics).not.toHaveBeenCalled()
  })

  it('busca o registro de auditoria', async () => {
    service.fetchAuditLog.mockResolvedValue([])
    const { wrapper } = createWrapper()

    const { result } = renderHook(() => useAuditLog(), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(service.fetchAuditLog).toHaveBeenCalledTimes(1)
  })
})
