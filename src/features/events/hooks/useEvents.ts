import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'
import { useAuthStore } from '@/core/stores/auth.store'
import { isOffline, queueMutation } from '@/core/services/offlineQueue.service'
import type { PublicRsvpFormSchema } from '@/core/schemas'
import type { Event, PaginatedItems, PublicRsvp } from '@/core/types/domain'
import {
  cancelEvent,
  cancelEventRsvp,
  checkInToEvent,
  checkInWithCode,
  confirmEventRsvp,
  createEvent,
  createPublicRsvp,
  fetchEvent,
  fetchEventAttendees,
  fetchEventsPage,
  fetchPublicEvent,
  updateEvent,
  type EventsPageQuery,
} from '../services/events.service'
import { DEFAULT_EVENTS_PAGE_SIZE } from '../services/events.service'
import type { CreateEventInput } from '@/mocks/db'

export const eventKeys = {
  all: ['events'] as const,
  list: (memberId: string) => ['events', 'list', memberId] as const,
  detail: (eventId: string, memberId: string) => ['events', 'detail', eventId, memberId] as const,
  public: (token: string) => ['events', 'public', token] as const,
  attendees: (eventId: string) => ['events', 'attendees', eventId] as const,
}

/** Lista paginada de eventos com filtros. */
export function useEventsPage(query: EventsPageQuery = {}) {
  const memberId = useAuthStore((state) => state.member?.id)
  return useInfiniteQuery({
    queryKey: [...eventKeys.list(memberId ?? 'anonymous'), query],
    queryFn: ({ pageParam }) =>
      fetchEventsPage(memberId ?? '', {
        ...query,
        page: pageParam,
        pageSize: query.pageSize ?? DEFAULT_EVENTS_PAGE_SIZE,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      const { page, totalPages } = lastPage.pagination
      return page < totalPages ? page + 1 : undefined
    },
    enabled: Boolean(memberId),
    staleTime: appConfig.query.staleTimeMs,
  })
}

export function flattenEventPages(data?: { pages: PaginatedItems<Event>[] }): Event[] {
  return (data?.pages ?? []).flatMap((page) => page.items)
}

export function useEvent(eventId: string | undefined) {
  const memberId = useAuthStore((state) => state.member?.id)
  return useQuery({
    queryKey: eventKeys.detail(eventId ?? '', memberId ?? 'anonymous'),
    queryFn: () => fetchEvent(eventId ?? '', memberId ?? ''),
    enabled: Boolean(eventId && memberId),
  })
}

export function useConfirmRsvp() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (eventId: string): Promise<Event | { queued: true }> => {
      // C7 — sem rede, a confirmação é enfileirada e sincroniza ao voltar.
      if (isOffline()) {
        queueMutation({
          method: 'POST',
          url: `/events/${eventId}/rsvps`,
          body: {},
          label: 'Confirmar presença',
        })
        return { queued: true }
      }
      return confirmEventRsvp(eventId, memberId ?? '')
    },
    onSuccess: async (result) => {
      if ('queued' in result) return
      queryClient.setQueryData(eventKeys.detail(result.id, memberId ?? ''), result)
      await queryClient.invalidateQueries({ queryKey: eventKeys.all })
    },
  })
}

export function useCancelRsvp() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (eventId: string) => cancelEventRsvp(eventId, memberId ?? ''),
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

/** Check-in com o código do evento (lido no QR code). */
export function useCheckInWithCode() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { eventId: string; code: string }) =>
      checkInWithCode(input.eventId, input.code, memberId ?? ''),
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

/** Lista de inscritos de um evento. */
export function useEventAttendees(eventId: string | undefined) {
  return useQuery({
    queryKey: eventKeys.attendees(eventId ?? ''),
    queryFn: () => fetchEventAttendees(eventId ?? ''),
    enabled: Boolean(eventId),
    staleTime: appConfig.query.staleTimeMs,
  })
}

export function useCreateEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateEventInput) => createEvent(input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: eventKeys.all })
    },
  })
}

export function useUpdateEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { eventId: string } & CreateEventInput) =>
      updateEvent(input.eventId, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: eventKeys.all })
    },
  })
}

export function useCancelEvent() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (eventId: string) => cancelEvent(eventId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: eventKeys.all })
    },
  })
}
