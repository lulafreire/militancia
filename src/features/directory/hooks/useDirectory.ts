import { useQuery } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'
import {
  fetchDirectoryMembers,
  fetchMemberProfile,
  type DirectoryMembersQuery,
} from '../services/directory.service'

export const directoryKeys = {
  all: ['directory'] as const,
  list: (query: DirectoryMembersQuery) => ['directory', 'list', query] as const,
  summaries: ['directory', 'summaries'] as const,
  detail: (memberId: string) => ['directory', 'member', memberId] as const,
}

export function useDirectoryMembers(query: DirectoryMembersQuery = {}) {
  return useQuery({
    queryKey: directoryKeys.list(query),
    queryFn: () => fetchDirectoryMembers(query),
    staleTime: appConfig.query.staleTimeMs * 2,
  })
}

/** Projeção leve usada pelo feed para resolver autores sem carregar coordenadas. */
export function useMemberSummaries() {
  return useQuery({
    queryKey: directoryKeys.summaries,
    queryFn: () => fetchDirectoryMembers({ page: 1, pageSize: 100 }),
    staleTime: appConfig.query.staleTimeMs * 2,
  })
}

/** Detalhe de um militante (página de perfil). */
export function useMemberProfile(memberId: string | undefined) {
  return useQuery({
    queryKey: directoryKeys.detail(memberId ?? ''),
    queryFn: () => fetchMemberProfile(memberId ?? ''),
    enabled: Boolean(memberId),
    staleTime: appConfig.query.staleTimeMs * 2,
  })
}
