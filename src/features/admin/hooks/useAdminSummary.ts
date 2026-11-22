import { useQuery } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'
import { fetchAdminSummary } from '../services/admin.service'

export const adminKeys = {
  summary: ['admin', 'summary'] as const,
}

export function useAdminSummary() {
  return useQuery({
    queryKey: adminKeys.summary,
    queryFn: fetchAdminSummary,
    staleTime: appConfig.query.staleTimeMs,
  })
}
