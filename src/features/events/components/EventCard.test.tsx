import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import '@/core/i18n'
import type { Event } from '@/core/types/domain'
import { formatDateTime } from '@/core/utils/format'
import { EventCard } from './EventCard'

const baseEvent: Event = {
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

function renderCard(event: Event = baseEvent) {
  return render(
    <MemoryRouter>
      <EventCard event={event} />
    </MemoryRouter>,
  )
}

describe('EventCard', () => {
  afterEach(() => {
    cleanup()
  })

  it('mostra título, cidade, categoria e número de vagas', () => {
    renderCard()

    expect(screen.getByText('Assembleia de bairro')).toBeInTheDocument()
    expect(screen.getByText('São Paulo · SP')).toBeInTheDocument()
    expect(screen.getByText('Assembleia')).toBeInTheDocument()
    expect(screen.getByText('25/100 vagas')).toBeInTheDocument()
    expect(screen.getByText('25%')).toBeInTheDocument()
  })

  it('exibe a data e o horário do evento', () => {
    renderCard()

    expect(screen.getByText(formatDateTime(baseEvent.startsAt))).toBeInTheDocument()
  })

  it('indica presença confirmada e evento cancelado', () => {
    renderCard({ ...baseEvent, hasRsvp: true, status: 'cancelled' })

    expect(screen.getByText('Presença confirmada')).toBeInTheDocument()
    expect(screen.getByText('Cancelado')).toBeInTheDocument()
  })

  it('não exibe chips de confirmação, cancelamento e término quando não se aplicam', () => {
    renderCard({ ...baseEvent, endsAt: undefined })

    expect(screen.queryByText('Presença confirmada')).not.toBeInTheDocument()
    expect(screen.queryByText('Cancelado')).not.toBeInTheDocument()
    expect(screen.queryByText(/Término:/)).not.toBeInTheDocument()
  })

  it('mostra o término quando o evento tem data de encerramento', () => {
    renderCard()

    expect(screen.getByText(/Término:/)).toBeInTheDocument()
  })

  it('expõe o progresso de capacidade preenchido', () => {
    renderCard()

    const progress = screen.getByRole('progressbar', {
      name: 'Assembleia de bairro: 25 de 100 vagas ocupadas (25%)',
    })
    expect(progress).toHaveAttribute('aria-valuetext', '25/100 (25%)')
  })

  it('trata evento sem capacidade como zero por cento', () => {
    renderCard({ ...baseEvent, capacity: 0, rsvpCount: 0 })

    expect(screen.getByText('0%')).toBeInTheDocument()
  })

  it('linka para o detalhe do evento', () => {
    renderCard()

    const link = screen.getByRole('link', { name: 'Ver mais' })
    expect(link).toHaveAttribute('href', '/eventos/e1')
  })
})
