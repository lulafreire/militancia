import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('@/core/services/api.client', () => ({
  apiClient: api,
  delay: vi.fn(async () => undefined),
}))

vi.mock('@/core/config/appConfig', () => ({
  appConfig: {
    useMocks: false,
  },
}))

import type { Event, EventAttendee, PublicRsvp } from '@/core/types/domain'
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
  fetchEvents,
  fetchEventsPage,
  fetchPublicEvent,
  updateEvent,
} from './events.service'

const event: Event = {
  id: 'e1',
  title: 'Assembleia de bairro',
  description: 'Encontro da militância do bairro.',
  address: 'Rua das Palmeiras, 120',
  city: 'São Paulo',
  state: 'SP',
  lat: -23.5412,
  lng: -46.6421,
  startsAt: '2026-12-10T19:00:00.000Z',
  endsAt: '2026-12-10T22:00:00.000Z',
  createdAt: '2026-11-01T12:00:00.000Z',
  updatedAt: '2026-11-20T12:00:00.000Z',
  capacity: 100,
  rsvpCount: 25,

  waitlistCount: 0,

  hasWaitlist: false,
  publicToken: 'pub-e1-token',
  checkedIn: false,
  hasRsvp: false,
  category: 'assembleia',
  timezone: 'America/Sao_Paulo',
  status: 'scheduled',
  checkInCode: 'CHK0001',
}

const pagination = { page: 1, pageSize: 12, total: 1, totalPages: 1 }

function mockGet(data: unknown) {
  api.get.mockResolvedValue({ data })
}

describe('events.service — caminho da API real', () => {
  beforeEach(() => {
    api.get.mockReset()
    api.post.mockReset()
    api.put.mockReset()
    api.delete.mockReset()
  })

  it('envia os filtros normalizados ao listar eventos', async () => {
    mockGet({ items: [event], pagination })

    const result = await fetchEventsPage('m1', {
      page: 2,
      pageSize: 20,
      q: '  saúde  ',
      city: 'Recife',
      period: 'upcoming',
      category: 'ato',
    })

    expect(api.get).toHaveBeenCalledWith('/events', {
      params: {
        page: 2,
        pageSize: 20,
        q: 'saúde',
        city: 'Recife',
        period: 'upcoming',
        category: 'ato',
      },
    })
    expect(result.items[0]?.id).toBe('e1')
    expect(result.pagination.total).toBe(1)
  })

  it('omite busca vazia, período "all" e filtros ausentes', async () => {
    mockGet({ items: [], pagination })

    await fetchEventsPage('m1', { q: '   ', period: 'all' })

    expect(api.get).toHaveBeenCalledWith('/events', {
      params: { page: 1, pageSize: 12 },
    })
  })

  it('rejeita payloads de eventos inválidos', async () => {
    mockGet({ items: [{ id: 'e1' }], pagination })

    await expect(fetchEventsPage('m1')).rejects.toBeTruthy()
  })

  it('lista os eventos retornando apenas os itens', async () => {
    mockGet({ items: [event], pagination })

    const result = await fetchEvents('m1')

    expect(api.get).toHaveBeenCalledWith('/events', { params: { page: 1, pageSize: 100 } })
    expect(result).toHaveLength(1)
    expect(result[0]?.title).toBe('Assembleia de bairro')
  })

  it('busca e valida o detalhe de um evento', async () => {
    mockGet(event)

    const result = await fetchEvent('e1', 'm1')

    expect(api.get).toHaveBeenCalledWith('/events/e1')
    expect(result.id).toBe('e1')
  })

  it('confirma e cancela a presença do militante', async () => {
    api.post.mockResolvedValue({ data: { ...event, hasRsvp: true } })
    api.delete.mockResolvedValue({ data: { ...event, hasRsvp: false } })

    const confirmed = await confirmEventRsvp('e1', 'm1')
    const cancelled = await cancelEventRsvp('e1', 'm1')

    expect(api.post).toHaveBeenCalledWith('/events/e1/rsvps', {})
    expect(api.delete).toHaveBeenCalledWith('/events/e1/rsvps')
    expect(confirmed.hasRsvp).toBe(true)
    expect(cancelled.hasRsvp).toBe(false)
  })

  it('registra o check-in com e sem código', async () => {
    api.post.mockResolvedValue({ data: { ...event, checkedIn: true } })

    await checkInToEvent('e1', 'm1')
    await checkInWithCode('e1', 'CHK0001', 'm1')

    expect(api.post).toHaveBeenNthCalledWith(1, '/events/e1/check-ins', {})
    expect(api.post).toHaveBeenNthCalledWith(2, '/events/e1/check-ins', { code: 'CHK0001' })
  })

  it('consulta o evento público pelo token', async () => {
    mockGet(event)

    const result = await fetchPublicEvent('pub-e1-token')

    expect(api.get).toHaveBeenCalledWith('/public/events/pub-e1-token')
    expect(result.publicToken).toBe('pub-e1-token')
  })

  it('cria o RSVP público com o consentimento registrado', async () => {
    const rsvp: PublicRsvp = {
      id: 'rsvp-1',
      eventId: 'e1',
      name: 'Visitante',
      email: 'visitante@example.org',
      createdAt: '2026-11-20T12:00:00.000Z',
      consentGivenAt: '2026-11-20T12:00:00.000Z',
      consentVersion: '2026-11-01',
    }
    api.post.mockResolvedValue({ data: rsvp })

    const input = { name: 'Visitante', email: 'visitante@example.org', consent: true }
    const result = await createPublicRsvp('pub-e1-token', input)

    expect(api.post).toHaveBeenCalledWith('/public/events/pub-e1-token/rsvps', input)
    expect(result.consentVersion).toBe('2026-11-01')
  })

  it('cria, atualiza e cancela eventos pelos verbos da API', async () => {
    api.post.mockResolvedValue({ data: event })
    api.put.mockResolvedValue({ data: { ...event, title: 'Assembleia atualizada' } })

    await createEvent({
      title: 'Assembleia de bairro',
      description: 'Encontro da militância do bairro.',
      address: 'Rua das Palmeiras, 120',
      city: 'São Paulo',
      state: 'SP',
      lat: -23.5412,
      lng: -46.6421,
      startsAt: '2026-12-10T19:00:00.000Z',
      capacity: 100,
      category: 'assembleia',
      timezone: 'America/Sao_Paulo',
    })
    await updateEvent('e1', {
      title: 'Assembleia atualizada',
      description: 'Encontro da militância do bairro.',
      address: 'Rua das Palmeiras, 120',
      city: 'São Paulo',
      state: 'SP',
      lat: -23.5412,
      lng: -46.6421,
      startsAt: '2026-12-10T19:00:00.000Z',
      capacity: 100,
      category: 'assembleia',
      timezone: 'America/Sao_Paulo',
    })
    await cancelEvent('e1')

    expect(api.post).toHaveBeenNthCalledWith(1, '/events', expect.objectContaining({ title: 'Assembleia de bairro' }))
    expect(api.put).toHaveBeenCalledWith('/events/e1', expect.objectContaining({ title: 'Assembleia atualizada' }))
    expect(api.post).toHaveBeenNthCalledWith(2, '/events/e1/cancellation', {})
  })

  it('lista os inscritos do evento', async () => {
    const attendees: EventAttendee[] = [
      {
        id: 'a1',
        name: 'Ana Souza',
        email: 'ana.souza@militancia.org',
        source: 'member',
        status: 'confirmed',
        registeredAt: '2026-11-20T12:00:00.000Z',
      },
    ]
    mockGet(attendees)

    const result = await fetchEventAttendees('e1')

    expect(api.get).toHaveBeenCalledWith('/events/e1/attendees')
    expect(result[0]?.name).toBe('Ana Souza')
  })
})
