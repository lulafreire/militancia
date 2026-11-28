import { z } from 'zod'
import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { eventAttendeeSchema, eventSchema, paginatedItemsSchema, publicRsvpSchema } from '@/core/schemas'
import type { PublicRsvpFormSchema } from '@/core/schemas'
import type {
  Event,
  EventAttendee,
  EventCategory,
  PaginatedItems,
  PublicRsvp,
} from '@/core/types/domain'
import type { CreateEventInput } from '@/mocks/db'
import { loadMockDb } from '@/mocks/loadMockDb'

const eventPageSchema = paginatedItemsSchema(eventSchema)
const attendeeListSchema = z.array(eventAttendeeSchema)

export interface EventsPageQuery {
  page?: number
  pageSize?: number
  q?: string
  city?: string
  period?: 'upcoming' | 'past' | 'all'
  category?: EventCategory
}

export const DEFAULT_EVENTS_PAGE_SIZE = 12

/** Eventos paginados com filtros (busca, cidade, período e categoria). */
export async function fetchEventsPage(
  memberId: string,
  query: EventsPageQuery = {},
): Promise<PaginatedItems<Event>> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(180)
    return mockDb.listEventsPage(memberId, query)
  }
  const { data } = await apiClient.get('/events', {
    params: {
      page: query.page ?? 1,
      pageSize: query.pageSize ?? DEFAULT_EVENTS_PAGE_SIZE,
      ...(query.q?.trim() ? { q: query.q.trim() } : {}),
      ...(query.city ? { city: query.city } : {}),
      ...(query.period && query.period !== 'all' ? { period: query.period } : {}),
      ...(query.category ? { category: query.category } : {}),
    },
  })
  return eventPageSchema.parse(data)
}

export async function fetchEvents(memberId: string): Promise<Event[]> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(180)
    return mockDb.listEvents(memberId)
  }
  const { data } = await apiClient.get('/events', { params: { page: 1, pageSize: 100 } })
  return eventPageSchema.parse(data).items
}

export async function fetchEvent(eventId: string, memberId: string): Promise<Event> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(140)
    const event = mockDb.getEvent(eventId, memberId)
    if (!event) throw new Error('Evento não encontrado')
    return event
  }
  const { data } = await apiClient.get(`/events/${eventId}`)
  return eventSchema.parse(data)
}

export async function confirmEventRsvp(eventId: string, memberId: string): Promise<Event> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(200)
    return mockDb.confirmRsvp(eventId, memberId)
  }
  const { data } = await apiClient.post(`/events/${eventId}/rsvps`, {})
  return eventSchema.parse(data)
}

export async function cancelEventRsvp(eventId: string, memberId: string): Promise<Event> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(200)
    return mockDb.cancelRsvp(eventId, memberId)
  }
  const { data } = await apiClient.delete(`/events/${eventId}/rsvps`)
  return eventSchema.parse(data)
}

export async function checkInToEvent(eventId: string, memberId: string): Promise<Event> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(200)
    return mockDb.checkIn(eventId, memberId)
  }
  const { data } = await apiClient.post(`/events/${eventId}/check-ins`, {})
  return eventSchema.parse(data)
}

/** Check-in realizado pelo participante lendo o QR code do evento. */
export async function checkInWithCode(
  eventId: string,
  code: string,
  memberId: string,
): Promise<Event> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(200)
    return mockDb.checkInByCode(code, memberId)
  }
  const { data } = await apiClient.post(`/events/${eventId}/check-ins`, { code })
  return eventSchema.parse(data)
}

export async function fetchPublicEvent(publicToken: string): Promise<Event> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(140)
    const event = mockDb.getEventByPublicToken(publicToken)
    if (!event) throw new Error('Evento não encontrado')
    return event
  }
  const { data } = await apiClient.get(`/public/events/${publicToken}`)
  return eventSchema.parse(data)
}

export async function createPublicRsvp(
  publicToken: string,
  input: PublicRsvpFormSchema,
): Promise<PublicRsvp> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(220)
    const event = mockDb.getEventByPublicToken(publicToken)
    if (!event) throw new Error('Evento não encontrado')
    return mockDb.addPublicRsvp(event.id, input)
  }
  const { data } = await apiClient.post(`/public/events/${publicToken}/rsvps`, input)
  return publicRsvpSchema.parse(data)
}

// ---------------------------------------------------------------------------
// Gestão de eventos (admin)
// ---------------------------------------------------------------------------

export async function createEvent(input: CreateEventInput): Promise<Event> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(220)
    const memberId = 'admin'
    return mockDb.createEvent(memberId, input)
  }
  const { data } = await apiClient.post('/events', input)
  return eventSchema.parse(data)
}

export async function updateEvent(eventId: string, input: CreateEventInput): Promise<Event> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(220)
    return mockDb.updateEvent(eventId, 'admin', input)
  }
  const { data } = await apiClient.put(`/events/${eventId}`, input)
  return eventSchema.parse(data)
}

export async function cancelEvent(eventId: string): Promise<Event> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(180)
    return mockDb.cancelEvent(eventId, 'admin')
  }
  const { data } = await apiClient.post(`/events/${eventId}/cancellation`, {})
  return eventSchema.parse(data)
}

/** Lista de inscritos do evento (organização/admin). */
export async function fetchEventAttendees(eventId: string): Promise<EventAttendee[]> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(160)
    return mockDb.listAttendees(eventId)
  }
  const { data } = await apiClient.get(`/events/${eventId}/attendees`)
  return attendeeListSchema.parse(data)
}
