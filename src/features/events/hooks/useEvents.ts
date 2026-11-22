import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'
import { useAuthStore } from '@/core/stores/auth.store'
import type { PublicRsvpFormSchema } from '@/core/schemas'
import type { Event, PublicRsvp } from '@/core/types/domain'
import {
  checkInToEvent,
  createPublicRsvp,
  fetchEvent,
  fetchEvents,
  fetchPublicEvent,
  toggleEventRsvp,
} from '../services/events.service'

export const eventKeys = {
  all: ['events'] as const,
  list: (memberId: string) => ['events', 'list', memberId] as const,
  detail: (eventId: string, memberId: string) => ['events', 'detail', eventId, memberId] as const,
  public: (token: string) => ['events', 'public', token] as const,
}

export function useEvents() {
  const memberId = useAuthStore((state) => state.member?.id)
  return useQuery({
    queryKey: eventKeys.list(memberId ?? 'anonymous'),
    queryFn: () => fetchEvents(memberId ?? ''),
    enabled: Boolean(memberId),
    staleTime: appConfig.query.staleTimeMs,
  })
}

export function useEvent(eventId: string | undefined) {
  const memberId = useAuthStore((state) => state.member?.id)
  return useQuery({
    queryKey: eventKeys.detail(eventId ?? '', memberId ?? 'anonymous'),
    queryFn: () => fetchEvent(eventId ?? '', memberId ?? ''),
    enabled: Boolean(eventId && memberId),
  })
}

export function useToggleRsvp() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (eventId: string) => toggleEventRsvp(eventId, memberId ?? ''),
    onSuccess: async (event: Event) => {
      queryClient.setQueryData(eventKeys.detail(event.id, memberId ?? ''), event)
      await queryClient.invalidateQueries({ queryKey: eventKeys.all })
    },
  })
}

export function useCheckIn() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (eventId: string) => checkInToEvent(eventId, memberId ?? ''),
    onSuccess: async (event: Event) => {
      queryClient.setQueryData(eventKeys.detail(event.id, memberId ?? ''), event)
      await queryClient.invalidateQueries({ queryKey: eventKeys.all })
    },
  })
}

export function usePublicEvent(token: string | undefined) {
  return useQuery({
    queryKey: eventKeys.public(token ?? ''),
    queryFn: () => fetchPublicEvent(token ?? ''),
    enabled: Boolean(token),
  })
}

export function useCreatePublicRsvp(token: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation<PublicRsvp, Error, PublicRsvpFormSchema>({
    mutationFn: (input) => createPublicRsvp(token ?? '', input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: eventKeys.public(token ?? '') })
    },
  })
}
