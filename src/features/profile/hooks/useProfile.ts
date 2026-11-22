import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/core/stores/auth.store'
import type { Member, OnboardingInput } from '@/core/types/domain'
import { fetchEngagementHistory } from '@/features/admin/services/admin.service'
import { updateProfile } from '../services/profile.service'

export const profileKeys = {
  history: (memberId: string) => ['profile', 'engagement', memberId] as const,
}

export function useUpdateProfile() {
  const queryClient = useQueryClient()
  return useMutation<Member, Error, { memberId: string; input: OnboardingInput }>({
    mutationFn: ({ memberId, input }) => updateProfile(memberId, input),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['directory'] }),
        queryClient.invalidateQueries({ queryKey: ['members'] }),
        queryClient.invalidateQueries({ queryKey: ['admin'] }),
      ])
    },
  })
}

export function useEngagementHistory() {
  const memberId = useAuthStore((state) => state.member?.id)
  return useQuery({
    queryKey: profileKeys.history(memberId ?? 'anonymous'),
    queryFn: () => fetchEngagementHistory(memberId ?? ''),
    enabled: Boolean(memberId),
  })
}
