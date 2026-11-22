import { useQuery } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'
import { fetchDirectoryMembers } from '../services/directory.service'

export const directoryKeys = {
  all: ['directory'] as const,
}

export function useDirectoryMembers() {
  return useQuery({
    queryKey: directoryKeys.all,
    queryFn: fetchDirectoryMembers,
    staleTime: appConfig.query.staleTimeMs * 2,
  })
}
