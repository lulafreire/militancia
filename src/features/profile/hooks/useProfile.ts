import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/core/stores/auth.store'
import type {
  Member,
  NotificationPreferences,
  OnboardingInput,
  PersonalDataExport,
} from '@/core/types/domain'
import { fetchEngagementHistory } from '@/features/admin/services/admin.service'
import {
  changePassword,
  deleteAccount,
  exportPersonalData,
  fetchNotificationPreferences,
  setNotificationPreferences,
  updateAvatar,
  updateProfile,
} from '../services/profile.service'

export const profileKeys = {
  history: (memberId: string) => ['profile', 'engagement', memberId] as const,
  notifications: (memberId: string) => ['profile', 'notifications', memberId] as const,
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

export function useUpdateAvatar() {
  const queryClient = useQueryClient()
  return useMutation<Member, Error, { memberId: string; dataUrl?: string }>({
    mutationFn: ({ memberId, dataUrl }) => updateAvatar(memberId, dataUrl),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['directory'] }),
        queryClient.invalidateQueries({ queryKey: ['members'] }),
      ])
    },
  })
}

export function useChangePassword() {
  return useMutation<void, Error, { memberId: string; currentPassword: string; password: string }>(
    {
      mutationFn: ({ memberId, currentPassword, password }) =>
        changePassword(memberId, currentPassword, password),
    },
  )
}

export function useExportPersonalData() {
  const memberId = useAuthStore((state) => state.member?.id)
  return useMutation<PersonalDataExport, Error, void>({
    mutationFn: () => exportPersonalData(memberId ?? ''),
  })
}

export function useDeleteAccount() {
  const memberId = useAuthStore((state) => state.member?.id)
  return useMutation<void, Error, void>({
    mutationFn: () => deleteAccount(memberId ?? ''),
  })
}

export function useNotificationPreferences() {
  const memberId = useAuthStore((state) => state.member?.id)
  return useQuery({
    queryKey: profileKeys.notifications(memberId ?? 'anonymous'),
    queryFn: () => fetchNotificationPreferences(memberId ?? ''),
    enabled: Boolean(memberId),
  })
}

export function useSetNotificationPreferences() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation<NotificationPreferences, Error, boolean>({
    mutationFn: (pushEnabled: boolean) =>
      setNotificationPreferences(memberId ?? '', pushEnabled),
    onSuccess: async (preferences) => {
      queryClient.setQueryData(profileKeys.notifications(memberId ?? 'anonymous'), preferences)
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
