import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { appConfig } from '@/core/config/appConfig'
import type { Event, PublicRsvp } from '@/core/types/domain'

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

import { PublicRsvpPage } from './PublicRsvpPage'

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
  rsvpCount: 10,

  waitlistCount: 0,

  hasWaitlist: false,
  publicToken: 'pub-e1-token',
  checkedIn: false,
  hasRsvp: false,
  category: 'assembleia',
  imageUrl: 'https://militancia.lulafreire.com.br/imagens/assembleia.jpg',
  timezone: 'America/Sao_Paulo',
  status: 'scheduled',
  checkInCode: 'CHK0001',
}

const rsvp: PublicRsvp = {
  id: 'rsvp-1',
  eventId: 'e1',
  name: 'Visitante',
  email: 'visitante@example.org',
  createdAt: '2026-11-20T12:00:00.000Z',
  consentGivenAt: '2026-11-20T12:00:00.000Z',
  consentVersion: '2026-11-01',
}

function renderPage(publicToken = 'pub-e1-token') {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/eventos/${publicToken}/publico`]}>
        <PublicRsvpPage publicToken={publicToken} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function fillForm(
  user: ReturnType<typeof userEvent.setup>,
  values: { name?: string; email?: string; phone?: string; consent?: boolean } = {},
) {
  if (values.name !== undefined) {
    await user.type(screen.getByLabelText(/^Nome/), values.name)
  }
  if (values.email !== undefined) {
    await user.type(screen.getByLabelText(/^E-mail/), values.email)
  }
  if (values.phone !== undefined) {
    await user.type(screen.getByLabelText(/^Telefone/), values.phone)
  }
  if (values.consent) {
    await user.click(screen.getByRole('checkbox'))
  }
}

describe('PublicRsvpPage', () => {
  let originalTitle: string

  beforeEach(() => {
    Object.values(service).forEach((mock) => mock.mockReset())
    originalTitle = document.title
    service.fetchPublicEvent.mockResolvedValue(event)
    service.createPublicRsvp.mockResolvedValue(rsvp)
  })

  afterEach(() => {
    cleanup()
    document.title = originalTitle
  })

  it('mostra o estado de carregamento enquanto busca o evento', () => {
    service.fetchPublicEvent.mockReturnValue(new Promise(() => undefined))

    renderPage()

    expect(screen.getByRole('status', { name: 'Carregando…' })).toBeInTheDocument()
  })

  it('mostra erro e caminho de volta quando o evento não existe', async () => {
    service.fetchPublicEvent.mockRejectedValue(new Error('Evento não encontrado'))

    renderPage()

    expect(await screen.findByText('Página não encontrada')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute(
      'href',
      '/login',
    )
  })

  it('mostra os dados do evento e o formulário de confirmação', async () => {
    renderPage()

    expect(
      await screen.findByRole('heading', { name: 'Assembleia de bairro' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Encontro da militância do bairro.')).toBeInTheDocument()
    expect(screen.getByText('10/100 vagas')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Nome/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^E-mail/)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Telefone/)).toBeInTheDocument()
    expect(screen.getByRole('checkbox')).not.toBeChecked()
    expect(
      screen.getByRole('link', { name: 'Política de privacidade' }),
    ).toHaveAttribute('href', '/privacidade')
  })

  it('aplica as meta tags de SEO do evento público', async () => {
    renderPage()

    await screen.findByRole('heading', { name: 'Assembleia de bairro' })

    await waitFor(() =>
      expect(document.title).toBe(`Assembleia de bairro — ${appConfig.partyName}`),
    )
    expect(
      document.head.querySelector('meta[property="og:type"]')?.getAttribute('content'),
    ).toBe('article')
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toContain(
      '/eventos/pub-e1-token/publico',
    )
  })

  it('exige o nome do participante', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByLabelText(/^Nome/)
    await user.click(screen.getByRole('button', { name: 'Confirmar presença' }))

    expect(await screen.findByText('Informe seu nome')).toBeInTheDocument()
    expect(service.createPublicRsvp).not.toHaveBeenCalled()
  })

  it('exige um e-mail válido', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByLabelText(/^Nome/)
    await fillForm(user, { name: 'Visitante', email: 'email-invalido' })
    await user.click(screen.getByRole('button', { name: 'Confirmar presença' }))

    expect(await screen.findByText('E-mail inválido')).toBeInTheDocument()
    expect(service.createPublicRsvp).not.toHaveBeenCalled()
  })

  it('exige o aceite da política de privacidade', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByLabelText(/^Nome/)
    await fillForm(user, { name: 'Visitante', email: 'visitante@example.org' })
    await user.click(screen.getByRole('button', { name: 'Confirmar presença' }))

    expect(
      await screen.findByText('É necessário aceitar a política de privacidade'),
    ).toBeInTheDocument()
    expect(service.createPublicRsvp).not.toHaveBeenCalled()
  })

  it('confirma a presença e exibe a mensagem de sucesso', async () => {
    const user = userEvent.setup()
    renderPage()

    await screen.findByLabelText(/^Nome/)
    await fillForm(user, {
      name: 'Visitante',
      email: 'visitante@example.org',
      phone: '11999999999',
      consent: true,
    })
    await user.click(screen.getByRole('button', { name: 'Confirmar presença' }))

    expect(service.createPublicRsvp).toHaveBeenCalledWith('pub-e1-token', {
      name: 'Visitante',
      email: 'visitante@example.org',
      phone: '11999999999',
      consent: true,
    })
    expect(await screen.findByText('Presença confirmada')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Visitante, sua presença em "Assembleia de bairro" está registrada. Enviaremos os detalhes por e-mail.',
      ),
    ).toBeInTheDocument()
  })

  it('informa quando o e-mail já está confirmado para o evento', async () => {
    const user = userEvent.setup()
    service.createPublicRsvp.mockRejectedValue(
      new Error('Este e-mail já está confirmado para este evento'),
    )
    renderPage()

    await screen.findByLabelText(/^Nome/)
    await fillForm(user, {
      name: 'Visitante',
      email: 'visitante@example.org',
      consent: true,
    })
    await user.click(screen.getByRole('button', { name: 'Confirmar presença' }))

    expect(
      await screen.findByText('Este e-mail já está confirmado para este evento'),
    ).toBeInTheDocument()
  })

  it('avisa quando as vagas do evento estão esgotadas', async () => {
    service.fetchPublicEvent.mockResolvedValue({ ...event, rsvpCount: 100 })

    renderPage()

    expect(await screen.findByText('Vagas esgotadas')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Confirmar presença' })).toBeDisabled()
  })
})
