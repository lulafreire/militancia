import type { ReactElement } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import type { Event, EventAttendee, Member } from '@/core/types/domain'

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

const csvExport = vi.hoisted(() => ({
  buildCsv: vi.fn(() => 'Nome;E-mail'),
  downloadCsv: vi.fn(),
  downloadTextFile: vi.fn(),
}))

const shareService = vi.hoisted(() => ({
  buildEventSharePayload: vi.fn((title: string, token: string) => ({
    title,
    text: `Participe do evento "${title}"`,
    url: `https://militancia.lulafreire.com.br/eventos/${token}/publico`,
  })),
  buildPublicEventUrl: vi.fn(
    (token: string) => `https://militancia.lulafreire.com.br/eventos/${token}/publico`,
  ),
  shareContent: vi.fn(async () => 'clipboard' as 'clipboard' | 'native'),
}))

vi.mock('./services/events.service', () => ({
  ...service,
  DEFAULT_EVENTS_PAGE_SIZE: 12,
}))

vi.mock('@/core/services/csvExport.service', () => csvExport)

vi.mock('@/core/services/share.service', () => shareService)

vi.mock('@/features/map/components/MapView', async () => {
  const React = await import('react')
  return {
    MapView: ({ members }: { members: unknown[] }): ReactElement =>
      React.createElement('div', { 'data-testid': 'event-map' }, `${members.length} local no mapa`),
  }
})

vi.mock('@/core/components/QrCode', async () => {
  const React = await import('react')
  return {
    QrCode: ({ value, label }: { value: string; label?: string }): ReactElement =>
      React.createElement(
        'div',
        { 'data-testid': 'qr-code', 'data-value': value },
        label ?? '',
      ),
  }
})

import { EventDetailPage } from './EventDetailPage'

const member: Member = {
  id: 'm1',
  name: 'Ana Souza',
  email: 'ana.souza@militancia.org',
  role: 'militante',
  city: 'São Paulo',
  state: 'SP',
  lat: -23.5505,
  lng: -46.6333,
  mapPrecision: 'exact',
  engagementPoints: 320,
  joinedAt: '2023-02-11T12:00:00.000Z',
  onboardingCompleted: true,
}

const admin: Member = {
  ...member,
  id: 'm-admin',
  name: 'Elisa Rocha',
  email: 'elisa.rocha@militancia.org',
  role: 'admin',
}

const HOUR = 60 * 60 * 1000

function offsetIso(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString()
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
    startsAt: offsetIso(0.5 * HOUR),
    endsAt: offsetIso(3 * HOUR),
    createdAt: offsetIso(-30 * 24 * HOUR),
    updatedAt: offsetIso(-HOUR),
    capacity: 100,
    rsvpCount: 10,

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

const attendee: EventAttendee = {
  id: 'a1',
  name: 'Ana Souza',
  email: 'ana.souza@militancia.org',
  phone: '11999999999',
  source: 'member',
  status: 'confirmed',
  registeredAt: '2026-11-20T12:00:00.000Z',
  checkedInAt: '2026-12-10T19:10:00.000Z',
}

function renderDetail(path = '/eventos/e1') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/eventos/:eventId" element={<EventDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function expectFeedback(message: string) {
  await waitFor(() => {
    // O alerta do snackbar fica dentro do container com aria-hidden quando há diálogo aberto.
    const alerts = screen.getAllByRole('alert', { hidden: true })
    expect(alerts.some((alert) => alert.textContent?.includes(message))).toBe(true)
  })
}

const writeText = vi.fn(async () => undefined)

function setupUser() {
  const user = userEvent.setup()
  // O userEvent substitui navigator.clipboard por um stub próprio: redefinimos para observá-lo.
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
  return user
}

describe('EventDetailPage', () => {
  beforeEach(() => {
    Object.values(service).forEach((mock) => mock.mockReset())
    csvExport.buildCsv.mockReset()
    csvExport.buildCsv.mockReturnValue('Nome;E-mail')
    csvExport.downloadCsv.mockReset()
    csvExport.downloadTextFile.mockReset()
    shareService.buildEventSharePayload.mockClear()
    shareService.buildPublicEventUrl.mockClear()
    shareService.shareContent.mockReset()
    shareService.shareContent.mockResolvedValue('clipboard')

    writeText.mockReset()
    writeText.mockResolvedValue(undefined)

    service.fetchEvent.mockResolvedValue(buildEvent())
    service.fetchEventAttendees.mockResolvedValue([])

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
    Reflect.deleteProperty(navigator, 'clipboard')
    useAuthStore.setState({
      token: null,
      member: null,
      isAuthenticated: false,
      sessionExpired: false,
      isValidating: false,
    })
  })

  it('mostra o estado de carregamento enquanto busca o evento', () => {
    service.fetchEvent.mockReturnValue(new Promise(() => undefined))

    renderDetail()

    expect(screen.getByRole('status', { name: 'Carregando…' })).toBeInTheDocument()
  })

  it('permite tentar novamente quando o evento falha ao carregar', async () => {
    const user = setupUser()
    service.fetchEvent
      .mockRejectedValueOnce(new Error('falha'))
      .mockResolvedValueOnce(buildEvent())

    renderDetail()

    expect(await screen.findByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(
      await screen.findByRole('heading', { name: 'Assembleia de bairro' }),
    ).toBeInTheDocument()
    expect(service.fetchEvent).toHaveBeenCalledTimes(2)
  })

  it('mostra os dados do evento e o progresso de vagas', async () => {
    renderDetail()

    expect(
      await screen.findByRole('heading', { name: 'Assembleia de bairro' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Encontro da militância do bairro.')).toBeInTheDocument()
    expect(screen.getByText('São Paulo')).toBeInTheDocument()
    expect(screen.getByText('Assembleia')).toBeInTheDocument()
    expect(screen.getByText('10/100 vagas')).toBeInTheDocument()
    expect(
      screen.getByRole('progressbar', {
        name: 'Assembleia de bairro: 10 de 100 vagas ocupadas (10%)',
      }),
    ).toBeInTheDocument()
    expect(screen.getByTestId('event-map')).toHaveTextContent('1 local no mapa')
  })

  it('mostra o término e a recorrência quando informados', async () => {
    service.fetchEvent.mockResolvedValue(
      buildEvent({ recurrence: { frequency: 'weekly' } }),
    )

    renderDetail()

    expect(await screen.findByText(/Término:/)).toBeInTheDocument()
    expect(screen.getByText(/Recorrência: Semanal/)).toBeInTheDocument()
  })

  it('confirma a presença do participante', async () => {
    const user = setupUser()
    service.confirmEventRsvp.mockResolvedValue(buildEvent({ hasRsvp: true, rsvpCount: 11 }))

    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Confirmar presença' }))

    expect(service.confirmEventRsvp).toHaveBeenCalledWith('e1', 'm1')
    await expectFeedback('Presença confirmada')
  })

  it('permite repetir a confirmação quando ela falha', async () => {
    const user = setupUser()
    service.confirmEventRsvp
      .mockRejectedValueOnce(new Error('Falha ao confirmar presença'))
      .mockResolvedValueOnce(buildEvent({ hasRsvp: true }))

    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Confirmar presença' }))
    await expectFeedback('Falha ao confirmar presença')

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    await waitFor(() => expect(service.confirmEventRsvp).toHaveBeenCalledTimes(2))
    await expectFeedback('Presença confirmada')
  })

  it('cancela a presença somente após a confirmação do diálogo', async () => {
    const user = setupUser()
    const eventWithRsvp = buildEvent({ hasRsvp: true, rsvpCount: 11 })
    service.fetchEvent.mockResolvedValue(eventWithRsvp)
    service.cancelEventRsvp.mockResolvedValue(buildEvent())

    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Cancelar presença' }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Cancelar presença?')

    await user.click(within(dialog).getByRole('button', { name: 'Sim, cancelar presença' }))

    expect(service.cancelEventRsvp).toHaveBeenCalledWith('e1', 'm1')
    await expectFeedback('Presença cancelada')
  })

  it('mantém a presença quando o cancelamento é descartado', async () => {
    const user = setupUser()
    service.fetchEvent.mockResolvedValue(buildEvent({ hasRsvp: true }))

    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Cancelar presença' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Manter presença' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(service.cancelEventRsvp).not.toHaveBeenCalled()
  })

  it('permite o check-in dentro da janela do evento', async () => {
    const user = setupUser()
    service.fetchEvent.mockResolvedValue(buildEvent({ hasRsvp: true }))
    service.checkInToEvent.mockResolvedValue(buildEvent({ hasRsvp: true, checkedIn: true }))

    renderDetail()

    const button = await screen.findByRole('button', { name: 'Fazer check-in' })
    expect(button).toBeEnabled()
    await user.click(button)

    expect(service.checkInToEvent).toHaveBeenCalledWith('e1', 'm1')
    await expectFeedback('Check-in realizado!')
  })

  it('bloqueia o check-in antes da abertura da janela', async () => {
    service.fetchEvent.mockResolvedValue(
      buildEvent({
        hasRsvp: true,
        startsAt: offsetIso(5 * HOUR),
        endsAt: offsetIso(8 * HOUR),
      }),
    )

    renderDetail()

    expect(await screen.findByRole('button', { name: 'Fazer check-in' })).toBeDisabled()
    expect(screen.getByText(/Check-in disponível a partir de/)).toBeInTheDocument()
  })

  it('bloqueia o check-in depois do encerramento da janela', async () => {
    service.fetchEvent.mockResolvedValue(
      buildEvent({
        hasRsvp: true,
        startsAt: offsetIso(-5 * HOUR),
        endsAt: offsetIso(-2 * HOUR),
      }),
    )

    renderDetail()

    expect(await screen.findByRole('button', { name: 'Fazer check-in' })).toBeDisabled()
    expect(screen.getByText('Prazo de check-in encerrado')).toBeInTheDocument()
  })

  it('não oferece check-in para quem já registrou presença', async () => {
    service.fetchEvent.mockResolvedValue(buildEvent({ hasRsvp: true, checkedIn: true }))

    renderDetail()

    expect(await screen.findByText('Check-in realizado!')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Fazer check-in' })).not.toBeInTheDocument()
  })

  it('avisa que o evento foi cancelado e bloqueia novas presenças', async () => {
    service.fetchEvent.mockResolvedValue(
      buildEvent({ status: 'cancelled', hasRsvp: true }),
    )

    renderDetail()

    expect(await screen.findByText('Este evento foi cancelado.')).toBeInTheDocument()
    expect(screen.getByText('Cancelado')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar presença' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Fazer check-in' })).toBeDisabled()
  })

  it('avisa quando as vagas estão esgotadas e oferece a fila de espera (C2.3)', async () => {
    service.fetchEvent.mockResolvedValue(buildEvent({ rsvpCount: 100 }))

    renderDetail()

    expect(await screen.findByText('Vagas esgotadas')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Entrar na fila de espera' })).toBeEnabled()
  })

  it('mostra o estado de quem está na fila de espera (C2.3)', async () => {
    service.fetchEvent.mockResolvedValue(
      buildEvent({ rsvpCount: 100, hasWaitlist: true, waitlistCount: 4 }),
    )

    renderDetail()

    expect(await screen.findByText('Na fila de espera')).toBeInTheDocument()
    expect(screen.getByText(/4 na fila de espera/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sair da fila' })).toBeEnabled()
  })

  it('registra o check-in manual pelo código do evento', async () => {
    const user = setupUser()
    service.checkInWithCode.mockResolvedValue(buildEvent({ checkedIn: true }))

    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Check-in por QR code' }))
    const dialog = await screen.findByRole('dialog')
    const qrCode = within(dialog).getByTestId('qr-code')
    expect(qrCode.getAttribute('data-value')).toContain('CHK0001')

    const input = within(dialog).getByPlaceholderText('CHK0001')
    await user.type(input, 'CHK0001')
    await user.click(within(dialog).getByRole('button', { name: 'Registrar presença com o código' }))

    expect(service.checkInWithCode).toHaveBeenCalledWith('e1', 'CHK0001', 'm1')
    await expectFeedback('Presença registrada pelo código do evento.')
  })

  it('não registra o check-in manual sem código preenchido', async () => {
    const user = setupUser()

    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Check-in por QR code' }))
    const dialog = await screen.findByRole('dialog')

    expect(within(dialog).getByRole('button', { name: 'Registrar presença com o código' })).toBeDisabled()
    expect(service.checkInWithCode).not.toHaveBeenCalled()
  })

  it('faz o check-in automaticamente pelo código recebido na URL', async () => {
    service.checkInWithCode.mockResolvedValue(buildEvent({ checkedIn: true }))

    renderDetail('/eventos/e1?code=CHK0001')

    await waitFor(() =>
      expect(service.checkInWithCode).toHaveBeenCalledWith('e1', 'CHK0001', 'm1'),
    )
    await expectFeedback('Presença registrada pelo código do evento.')
  })

  it('mostra o erro quando o código da URL é inválido', async () => {
    service.checkInWithCode.mockRejectedValue(new Error('Código de check-in inválido'))

    renderDetail('/eventos/e1?code=XXXX')

    await expectFeedback('Código de check-in inválido')
  })

  it('lista os inscritos para a organização', async () => {
    const user = setupUser()
    useAuthStore.setState({ member: admin, isAuthenticated: true })
    service.fetchEventAttendees.mockResolvedValue([attendee])

    renderDetail()

    await user.click(await screen.findByRole('button', { name: /Lista de inscritos/ }))
    const dialog = await screen.findByRole('dialog')

    expect(within(dialog).getByText('Ana Souza')).toBeInTheDocument()
    expect(within(dialog).getByText('ana.souza@militancia.org')).toBeInTheDocument()
    expect(within(dialog).getByText('Militante')).toBeInTheDocument()
    expect(within(dialog).getByText('Confirmada')).toBeInTheDocument()
  })

  it('exporta a lista de inscritos em CSV', async () => {
    const user = setupUser()
    useAuthStore.setState({ member: admin, isAuthenticated: true })
    service.fetchEventAttendees.mockResolvedValue([attendee])

    renderDetail()

    await user.click(await screen.findByRole('button', { name: /Lista de inscritos/ }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Exportar CSV' }))

    expect(csvExport.downloadCsv).toHaveBeenCalledWith('inscritos-e1.csv', 'Nome;E-mail')
    await expectFeedback('Arquivo CSV gerado.')
  })

  it('informa quando não há inscritos e bloqueia a exportação', async () => {
    const user = setupUser()
    useAuthStore.setState({ member: admin, isAuthenticated: true })
    service.fetchEventAttendees.mockResolvedValue([])

    renderDetail()

    await user.click(await screen.findByRole('button', { name: /Lista de inscritos/ }))
    const dialog = await screen.findByRole('dialog')

    expect(within(dialog).getByText('Nada por aqui ainda.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Exportar CSV' })).toBeDisabled()
  })

  it('esconde a lista de inscritos para militares sem permissão', async () => {
    renderDetail()

    await screen.findByRole('heading', { name: 'Assembleia de bairro' })

    expect(screen.queryByRole('button', { name: /Lista de inscritos/ })).not.toBeInTheDocument()
  })

  it('gera o arquivo de calendário do evento', async () => {
    const user = setupUser()

    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Adicionar ao calendário' }))

    expect(csvExport.downloadTextFile).toHaveBeenCalledWith(
      'assembleia-de-bairro.ics',
      expect.stringContaining('BEGIN:VCALENDAR'),
      'text/calendar',
    )
    await expectFeedback('Arquivo de calendário gerado.')
  })

  it('compartilha o evento e confirma o link copiado', async () => {
    const user = setupUser()

    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Compartilhar' }))

    expect(shareService.shareContent).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Assembleia de bairro' }),
    )
    await expectFeedback('Link copiado!')
  })

  it('copia o link público do evento', async () => {
    const user = setupUser()

    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Copiar link' }))

    expect(writeText).toHaveBeenCalledWith(
      'https://militancia.lulafreire.com.br/eventos/pub-e1-token/publico',
    )
    await expectFeedback('Link copiado!')
  })

  it('avisa quando não é possível copiar o link', async () => {
    const user = setupUser()
    writeText.mockRejectedValue(new Error('sem permissão'))

    renderDetail()

    await user.click(await screen.findByRole('button', { name: 'Copiar link' }))

    await expectFeedback('Não foi possível copiar o link. Tente novamente.')
  })
})
