import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'
import {
  createMemberInteraction,
  fetchDirectoryMembers,
  fetchMemberInteractions,
  fetchMemberProfile,
  type DirectoryMembersQuery,
} from '../services/directory.service'
import type { InteractionInput } from '@/core/types/domain'

export const directoryKeys = {
  all: ['directory'] as const,
  list: (query: DirectoryMembersQuery) => ['directory', 'list', query] as const,
  summaries: ['directory', 'summaries'] as const,
  detail: (memberId: string) => ['directory', 'member', memberId] as const,
  interactions: (memberId: string) => ['directory', 'member', memberId, 'interactions'] as const,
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

/** F3 — histórico de interações da organização com o militante (admin). */
export function useMemberInteractions(memberId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: directoryKeys.interactions(memberId ?? ''),
    queryFn: () => fetchMemberInteractions(memberId ?? ''),
    enabled: Boolean(memberId) && enabled,
    staleTime: appConfig.query.staleTimeMs,
  })
}

/** F3 — registra uma interação e atualiza o histórico na hora. */
export function useCreateInteraction(memberId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: InteractionInput) => createMemberInteraction(memberId, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: directoryKeys.interactions(memberId),
      })
    },
  })
}
