import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/core/stores/auth.store'
import type { Event, Member, PublicRsvp } from '@/core/types/domain'

const service = vi.hoisted(() => ({
  cancelEvent: vi.fn(),
  cancelEventRsvp: vi.fn(),
  checkInToEvent: vi.fn(),
  checkInWithCode: vi.fn(),
  confirmEventRsvp: vi.fn(),
  createEvent: vi.fn(),
  createPublicRsvp: vi.fn(),
  fetchEvent: vi.fn(),
  fetchEventAttendees: vi.fn(),
  fetchEventsPage: vi.fn(),
  fetchPublicEvent: vi.fn(),
  updateEvent: vi.fn(),
}))

vi.mock('../services/events.service', () => ({
  ...service,
  DEFAULT_EVENTS_PAGE_SIZE: 12,
}))

import {
  eventKeys,
  flattenEventPages,
  useCancelEvent,
  useCancelRsvp,
  useCheckIn,
  useCheckInWithCode,
  useConfirmRsvp,
  useCreateEvent,
  useCreatePublicRsvp,
  useEvent,
  useEventAttendees,
  useEventsPage,
  usePublicEvent,
  useUpdateEvent,
} from './useEvents'

const member: Member = {
  id: 'm1',
  name: 'Ana Souza',
  email: 'ana.souza@militancia.org',
  role: 'coordenador',
  city: 'São Paulo',
  state: 'SP',
  lat: -23.5505,
  lng: -46.6333,
  mapPrecision: 'exact',
  engagementPoints: 320,
  joinedAt: '2023-02-11T12:00:00.000Z',
  onboardingCompleted: true,
}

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

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })
}

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }
}

describe('useEvents', () => {
  beforeEach(() => {
    Object.values(service).forEach((mock) => mock.mockReset())
    useAuthStore.setState({
      token: 'token-1',
      member,
      isAuthenticated: true,
      sessionExpired: false,
      isValidating: false,
    })
  })

  afterEach(() => {
    cleanup()
    useAuthStore.setState({
      token: null,
      member: null,
      isAuthenticated: false,
      sessionExpired: false,
      isValidating: false,
    })
  })

  it('busca a primeira página de eventos com o tamanho padrão', async () => {
    service.fetchEventsPage.mockResolvedValue({
      items: [event],
      pagination: { page: 1, pageSize: 12, total: 1, totalPages: 1 },
    })
    const queryClient = createQueryClient()

    const { result } = renderHook(() => useEventsPage({ period: 'upcoming' }), {
      wrapper: createWrapper(queryClient),
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(service.fetchEventsPage).toHaveBeenCalledWith('m1', {
      period: 'upcoming',
      page: 1,
      pageSize: 12,
    })
    expect(result.current.data?.pages[0]?.items[0]?.id).toBe('e1')
  })

  it('avança para a próxima página quando ainda há resultados', async () => {
    service.fetchEventsPage
      .mockResolvedValueOnce({
        items: [event],
        pagination: { page: 1, pageSize: 12, total: 2, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        items: [{ ...event, id: 'e2' }],
        pagination: { page: 2, pageSize: 12, total: 2, totalPages: 2 },
      })
    const queryClient = createQueryClient()

    const { result } = renderHook(() => useEventsPage(), {
      wrapper: createWrapper(queryClient),
    })

    await waitFor(() => expect(result.current.hasNextPage).toBe(true))
    await result.current.fetchNextPage()

    await waitFor(() => expect(service.fetchEventsPage).toHaveBeenCalledTimes(2))
    expect(service.fetchEventsPage).toHaveBeenLastCalledWith('m1', { page: 2, pageSize: 12 })
    expect(result.current.data?.pages).toHaveLength(2)
  })

  it('não busca eventos sem.member autenticado', async () => {
    useAuthStore.setState({ member: null, isAuthenticated: false })
    const queryClient = createQueryClient()

    const { result } = renderHook(() => useEventsPage(), {
      wrapper: createWrapper(queryClient),
    })

    await waitFor(() => expect(result.current.fetchStatus).toBe('idle'))
    expect(service.fetchEventsPage).not.toHaveBeenCalled()
  })

  it('achata as páginas do feed infinito de eventos', () => {
    expect(flattenEventPages(undefined)).toEqual([])
    expect(
      flattenEventPages({
        pages: [
          { items: [event], pagination: { page: 1, pageSize: 12, total: 2, totalPages: 2 } },
          {
            items: [{ ...event, id: 'e2' }],
            pagination: { page: 2, pageSize: 12, total: 2, totalPages: 2 },
          },
        ],
      }),
    ).toHaveLength(2)
  })

  it('busca o detalhe do evento do membro logado', async () => {
    service.fetchEvent.mockResolvedValue(event)
    const queryClient = createQueryClient()

    const { result } = renderHook(() => useEvent('e1'), {
      wrapper: createWrapper(queryClient),
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(service.fetchEvent).toHaveBeenCalledWith('e1', 'm1')
    expect(result.current.data?.title).toBe('Assembleia de bairro')
  })

  it('não busca o detalhe sem o identificador do evento', async () => {
    const queryClient = createQueryClient()

    const { result } = renderHook(() => useEvent(undefined), {
      wrapper: createWrapper(queryClient),
    })

    await waitFor(() => expect(result.current.fetchStatus).toBe('idle'))
    expect(service.fetchEvent).not.toHaveBeenCalled()
  })

  it('atualiza o cache do evento e invalida a lista ao confirmar presença', async () => {
    const updated = { ...event, hasRsvp: true, rsvpCount: 26 }
    service.confirmEventRsvp.mockResolvedValue(updated)
    const queryClient = createQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useConfirmRsvp(), {
      wrapper: createWrapper(queryClient),
    })

    await result.current.mutateAsync('e1')

    expect(service.confirmEventRsvp).toHaveBeenCalledWith('e1', 'm1')
    expect(queryClient.getQueryData(eventKeys.detail('e1', 'm1'))).toEqual(updated)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: eventKeys.all })
  })

  it('cancela a presença e reflete o resultado no cache', async () => {
    const updated = { ...event, hasRsvp: false }
    service.cancelEventRsvp.mockResolvedValue(updated)
    const queryClient = createQueryClient()

    const { result } = renderHook(() => useCancelRsvp(), {
      wrapper: createWrapper(queryClient),
    })

    await result.current.mutateAsync('e1')

    expect(service.cancelEventRsvp).toHaveBeenCalledWith('e1', 'm1')
    expect(queryClient.getQueryData(eventKeys.detail('e1', 'm1'))).toEqual(updated)
  })

  it('registra o check-in do participante', async () => {
    const updated = { ...event, checkedIn: true }
    service.checkInToEvent.mockResolvedValue(updated)
    const queryClient = createQueryClient()

    const { result } = renderHook(() => useCheckIn(), {
      wrapper: createWrapper(queryClient),
    })

    await result.current.mutateAsync('e1')

    expect(service.checkInToEvent).toHaveBeenCalledWith('e1', 'm1')
    expect(queryClient.getQueryData(eventKeys.detail('e1', 'm1'))).toEqual(updated)
  })

  it('registra o check-in pelo código do evento', async () => {
    const updated = { ...event, checkedIn: true }
    service.checkInWithCode.mockResolvedValue(updated)
    const queryClient = createQueryClient()

    const { result } = renderHook(() => useCheckInWithCode(), {
      wrapper: createWrapper(queryClient),
    })

    await result.current.mutateAsync({ eventId: 'e1', code: 'CHK0001' })

    expect(service.checkInWithCode).toHaveBeenCalledWith('e1', 'CHK0001', 'm1')
    expect(queryClient.getQueryData(eventKeys.detail('e1', 'm1'))).toEqual(updated)
  })

  it('busca o evento público pelo token informado', async () => {
    service.fetchPublicEvent.mockResolvedValue(event)
    const queryClient = createQueryClient()

    const { result } = renderHook(() => usePublicEvent('pub-e1-token'), {
      wrapper: createWrapper(queryClient),
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(service.fetchPublicEvent).toHaveBeenCalledWith('pub-e1-token')
  })

  it('não busca o evento público sem token', async () => {
    const queryClient = createQueryClient()

    const { result } = renderHook(() => usePublicEvent(undefined), {
      wrapper: createWrapper(queryClient),
    })

    await waitFor(() => expect(result.current.fetchStatus).toBe('idle'))
    expect(service.fetchPublicEvent).not.toHaveBeenCalled()
  })

  it('cria o RSVP público e invalida a consulta do evento', async () => {
    const rsvp: PublicRsvp = {
      id: 'rsvp-1',
      eventId: 'e1',
      name: 'Visitante',
      email: 'visitante@example.org',
      createdAt: '2026-11-20T12:00:00.000Z',
      consentGivenAt: '2026-11-20T12:00:00.000Z',
      consentVersion: '2026-11-01',
    }
    service.createPublicRsvp.mockResolvedValue(rsvp)
    const queryClient = createQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useCreatePublicRsvp('pub-e1-token'), {
      wrapper: createWrapper(queryClient),
    })

    const input = { name: 'Visitante', email: 'visitante@example.org', consent: true }
    await result.current.mutateAsync(input)

    expect(service.createPublicRsvp).toHaveBeenCalledWith('pub-e1-token', input)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: eventKeys.public('pub-e1-token') })
  })

  it('lista os inscritos do evento', async () => {
    service.fetchEventAttendees.mockResolvedValue([
      {
        id: 'a1',
        name: 'Ana Souza',
        source: 'member',
        status: 'confirmed',
        registeredAt: '2026-11-20T12:00:00.000Z',
      },
    ])
    const queryClient = createQueryClient()

    const { result } = renderHook(() => useEventAttendees('e1'), {
      wrapper: createWrapper(queryClient),
    })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(service.fetchEventAttendees).toHaveBeenCalledWith('e1')
    expect(result.current.data?.[0]?.name).toBe('Ana Souza')
  })

  it('não lista inscritos sem o identificador do evento', async () => {
    const queryClient = createQueryClient()

    const { result } = renderHook(() => useEventAttendees(undefined), {
      wrapper: createWrapper(queryClient),
    })

    await waitFor(() => expect(result.current.fetchStatus).toBe('idle'))
    expect(service.fetchEventAttendees).not.toHaveBeenCalled()
  })

  it('cria um evento e invalida a lista de eventos', async () => {
    service.createEvent.mockResolvedValue(event)
    const queryClient = createQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useCreateEvent(), {
      wrapper: createWrapper(queryClient),
    })

    await result.current.mutateAsync({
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

    expect(service.createEvent).toHaveBeenCalledTimes(1)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: eventKeys.all })
  })

  it('atualiza um evento e invalida a lista de eventos', async () => {
    service.updateEvent.mockResolvedValue(event)
    const queryClient = createQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useUpdateEvent(), {
      wrapper: createWrapper(queryClient),
    })

    await result.current.mutateAsync({
      eventId: 'e1',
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

    expect(service.updateEvent).toHaveBeenCalledTimes(1)
    expect(invalidate).toHaveBeenCalledWith({ queryKey: eventKeys.all })
  })

  it('cancela um evento e invalida a lista de eventos', async () => {
    service.cancelEvent.mockResolvedValue({ ...event, status: 'cancelled' })
    const queryClient = createQueryClient()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')

    const { result } = renderHook(() => useCancelEvent(), {
      wrapper: createWrapper(queryClient),
    })

    await result.current.mutateAsync('e1')

    expect(service.cancelEvent).toHaveBeenCalledWith('e1')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: eventKeys.all })
  })
})
