import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import type { Event, Member } from '@/core/types/domain'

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

vi.mock('./services/events.service', () => ({
  ...service,
  DEFAULT_EVENTS_PAGE_SIZE: 12,
}))

import { EventsPage } from './EventsPage'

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

function buildEvent(overrides: Partial<Event> = {}): Event {
  return {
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
    ...overrides,
  }
}

function pageWith(items: Event[]) {
  return {
    items,
    pagination: { page: 1, pageSize: 12, total: items.length, totalPages: 1 },
  }
}

function renderEvents() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('EventsPage', () => {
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

  it('mostra o estado de carregamento enquanto busca os eventos', () => {
    service.fetchEventsPage.mockReturnValue(new Promise(() => undefined))

    renderEvents()

    expect(screen.getByRole('status', { name: 'Carregando…' })).toBeInTheDocument()
  })

  it('permite tentar novamente quando a busca falha', async () => {
    const user = userEvent.setup()
    service.fetchEventsPage
      .mockRejectedValueOnce(new Error('falha'))
      .mockResolvedValueOnce(pageWith([buildEvent()]))

    renderEvents()

    expect(await screen.findByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByText('Assembleia de bairro')).toBeInTheDocument()
    expect(service.fetchEventsPage).toHaveBeenCalledTimes(2)
  })

  it('mostra estado vazio quando não há eventos', async () => {
    service.fetchEventsPage.mockResolvedValue(pageWith([]))

    renderEvents()

    expect(await screen.findByText('Nada por aqui ainda.')).toBeInTheDocument()
  })

  it('lista os eventos encontrados com o link para o detalhe', async () => {
    service.fetchEventsPage.mockResolvedValue(
      pageWith([
        buildEvent(),
        buildEvent({
          id: 'e2',
          title: 'Ato pela Saúde Pública',
          city: 'Rio de Janeiro',
          state: 'RJ',
          category: 'ato',
        }),
      ]),
    )

    renderEvents()

    expect(await screen.findByText('Assembleia de bairro')).toBeInTheDocument()
    expect(screen.getByText('Ato pela Saúde Pública')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Ver mais' })).toHaveLength(2)
  })

  it('filtra os eventos pelo termo buscado', async () => {
    const user = userEvent.setup()
    service.fetchEventsPage.mockResolvedValue(pageWith([buildEvent()]))

    renderEvents()

    await screen.findByText('Assembleia de bairro')
    await user.type(screen.getByLabelText('Buscar por título, cidade ou endereço'), 'saúde')

    await waitFor(
      () =>
        expect(service.fetchEventsPage).toHaveBeenLastCalledWith(
          'm1',
          expect.objectContaining({ q: 'saúde' }),
        ),
      { timeout: 3000 },
    )
  })

  it('filtra os eventos pela cidade selecionada', async () => {
    const user = userEvent.setup()
    service.fetchEventsPage.mockResolvedValue(
      pageWith([buildEvent(), buildEvent({ id: 'e2', title: 'Ato', city: 'Recife', state: 'PE' })]),
    )

    renderEvents()

    await screen.findByText('Assembleia de bairro')
    await user.click(screen.getByLabelText('Cidade'))
    await user.click(await screen.findByRole('option', { name: 'Recife' }))

    await waitFor(() =>
      expect(service.fetchEventsPage).toHaveBeenLastCalledWith(
        'm1',
        expect.objectContaining({ city: 'Recife' }),
      ),
    )
  })

  it('filtra os eventos pela categoria selecionada', async () => {
    const user = userEvent.setup()
    service.fetchEventsPage.mockResolvedValue(pageWith([buildEvent()]))

    renderEvents()

    await screen.findByText('Assembleia de bairro')
    await user.click(screen.getByLabelText('Categoria'))
    await user.click(await screen.findByRole('option', { name: 'Ato' }))

    await waitFor(() =>
      expect(service.fetchEventsPage).toHaveBeenLastCalledWith(
        'm1',
        expect.objectContaining({ category: 'ato' }),
      ),
    )
  })

  it('filtra os eventos pelo período selecionado', async () => {
    const user = userEvent.setup()
    service.fetchEventsPage.mockResolvedValue(pageWith([buildEvent()]))

    renderEvents()

    await screen.findByText('Assembleia de bairro')
    await user.click(screen.getByRole('button', { name: 'Passados' }))

    await waitFor(() =>
      expect(service.fetchEventsPage).toHaveBeenLastCalledWith(
        'm1',
        expect.objectContaining({ period: 'past' }),
      ),
    )
  })

  it('consulta os próximos eventos por padrão', async () => {
    service.fetchEventsPage.mockResolvedValue(pageWith([buildEvent()]))

    renderEvents()

    await screen.findByText('Assembleia de bairro')
    expect(service.fetchEventsPage).toHaveBeenCalledWith('m1', {
      q: '',
      period: 'upcoming',
      page: 1,
      pageSize: 12,
    })
  })
})
