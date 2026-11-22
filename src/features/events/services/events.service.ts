import { z } from 'zod'
import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { eventSchema, publicRsvpSchema } from '@/core/schemas'
import type { PublicRsvpFormSchema } from '@/core/schemas'
import type { Event, PublicRsvp } from '@/core/types/domain'
import { mockDb } from '@/mocks/db'

const eventListSchema = z.array(eventSchema)

export async function fetchEvents(memberId: string): Promise<Event[]> {
  if (appConfig.useMocks) {
    await delay(180)
    return mockDb.listEvents(memberId)
  }
  const { data } = await apiClient.get('/events')
  return eventListSchema.parse(data)
}

export async function fetchEvent(eventId: string, memberId: string): Promise<Event> {
  if (appConfig.useMocks) {
    await delay(140)
    const event = mockDb.getEvent(eventId, memberId)
    if (!event) throw new Error('Evento não encontrado')
    return event
  }
  const { data } = await apiClient.get(`/events/${eventId}`)
  return eventSchema.parse(data)
}

export async function toggleEventRsvp(eventId: string, memberId: string): Promise<Event> {
  if (appConfig.useMocks) {
    await delay(200)
    return mockDb.toggleRsvp(eventId, memberId)
  }
  const { data } = await apiClient.post(`/events/${eventId}/rsvps`, {})
  return eventSchema.parse(data)
}

export async function checkInToEvent(eventId: string, memberId: string): Promise<Event> {
  if (appConfig.useMocks) {
    await delay(200)
    return mockDb.checkIn(eventId, memberId)
  }
  const { data } = await apiClient.post(`/events/${eventId}/check-ins`, {})
  return eventSchema.parse(data)
}

// Link público: o token identifica o evento sem exigir autenticação.
export async function fetchPublicEvent(publicToken: string): Promise<Event> {
  if (appConfig.useMocks) {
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
    await delay(220)
    const event = mockDb.getEventByPublicToken(publicToken)
    if (!event) throw new Error('Evento não encontrado')
    return mockDb.addPublicRsvp(event.id, input)
  }
  const { data } = await apiClient.post(`/public/events/${publicToken}/rsvps`, input)
  return publicRsvpSchema.parse(data)
}
