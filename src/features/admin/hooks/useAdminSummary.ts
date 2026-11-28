import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'
import type {
  AdminMetrics,
  AuditEntry,
  ContentReport,
  MemberRole,
  MemberSummary,
} from '@/core/types/domain'
import {
  fetchAdminMembers,
  fetchAdminMetrics,
  fetchAdminSummary,
  fetchAuditLog,
  fetchContentReports,
  moderatePost,
  resolveContentReport,
  updateMemberRole,
  type AdminMembersQuery,
} from '../services/admin.service'

export const adminKeys = {
  all: ['admin'] as const,
  summary: ['admin', 'summary'] as const,
  members: (query: AdminMembersQuery) => ['admin', 'members', query] as const,
  reports: ['admin', 'reports'] as const,
  metrics: (from: string, to: string) => ['admin', 'metrics', from, to] as const,
  audit: ['admin', 'audit'] as const,
}

export function useAdminSummary() {
  return useQuery({
    queryKey: adminKeys.summary,
    queryFn: fetchAdminSummary,
    staleTime: appConfig.query.staleTimeMs,
  })
}

export function useAdminMembers(query: AdminMembersQuery = {}) {
  return useQuery({
    queryKey: adminKeys.members(query),
    queryFn: () => fetchAdminMembers(query),
    staleTime: appConfig.query.staleTimeMs,
  })
}

export function useUpdateMemberRole() {
  const queryClient = useQueryClient()
  return useMutation<MemberSummary, Error, { memberId: string; role: MemberRole }>({
    mutationFn: ({ memberId, role }) => updateMemberRole(memberId, role),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['directory'] }),
        queryClient.invalidateQueries({ queryKey: ['members'] }),
      ])
    },
  })
}

export function useContentReports() {
  return useQuery({
    queryKey: adminKeys.reports,
    queryFn: fetchContentReports,
    staleTime: appConfig.query.staleTimeMs,
  })
}

export function useResolveContentReport() {
  const queryClient = useQueryClient()
  return useMutation<ContentReport, Error, { reportId: string; status: 'resolved' | 'dismissed' }>(
    {
      mutationFn: ({ reportId, status }) => resolveContentReport(reportId, status),
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: adminKeys.reports })
        await queryClient.invalidateQueries({ queryKey: adminKeys.all })
      },
    },
  )
}

export function useModeratePost() {
  const queryClient = useQueryClient()
  return useMutation<void, Error, { postId: string; action: 'remove' | 'restore' }>({
    mutationFn: ({ postId, action }) => moderatePost(postId, action),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['feed'] })
      await queryClient.invalidateQueries({ queryKey: adminKeys.all })
    },
  })
}

export function useAdminMetrics(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: adminKeys.metrics(from, to),
    queryFn: () => fetchAdminMetrics(from, to),
    enabled,
    staleTime: appConfig.query.staleTimeMs,
  })
}

export function useAuditLog() {
  return useQuery({
    queryKey: adminKeys.audit,
    queryFn: fetchAuditLog,
    staleTime: appConfig.query.staleTimeMs,
  })
}

export type { AdminMetrics, AuditEntry }
