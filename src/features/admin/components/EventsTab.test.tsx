import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import type { Event } from '@/core/types/domain'
import { EventsTab } from './EventsTab'

const hooks = vi.hoisted(() => ({
  useEventsPage: vi.fn(),
  cancelMutate: vi.fn(),
  dialogProps: null as null | { open: boolean; event: Event | null },
}))

vi.mock('@/features/events/hooks/useEvents', () => ({
  useEventsPage: (query: unknown) => hooks.useEventsPage(query),
  useCancelEvent: () => ({ mutate: hooks.cancelMutate, isPending: false }),
}))

vi.mock('./EventFormDialog', () => ({
  EventFormDialog: ({
    open,
    event,
    onSaved,
  }: {
    open: boolean
    event: Event | null
    onSaved: () => void
  }) => {
    hooks.dialogProps = { open, event }
    if (!open) return null
    return (
      <div data-testid="event-form-dialog">
        <span data-testid="dialog-event-id">{event?.id ?? 'novo'}</span>
        <button type="button" onClick={onSaved}>
          salvar-dialogo
        </button>
      </div>
    )
  },
}))

function makeEvent(overrides: Partial<Event> = {}): Event {
  return {
    id: 'event-1',
    title: 'Assembleia do bairro',
    description: 'Descrição do evento',
    address: 'Praça da Sé',
    city: 'São Paulo',
    state: 'SP',
    lat: -23.55,
    lng: -46.63,
    startsAt: '2026-12-10T18:00:00.000Z',
    endsAt: '2026-12-10T20:00:00.000Z',
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-01T10:00:00.000Z',
    capacity: 100,
    rsvpCount: 10,

    waitlistCount: 0,

    hasWaitlist: false,
    publicToken: 'token-1',
    checkedIn: false,
    hasRsvp: false,
    category: 'assembleia',
    timezone: 'America/Sao_Paulo',
    status: 'scheduled',
    checkInCode: 'ABCD',
    ...overrides,
  }
}

function page(items: Event[]) {
  return {
    items,
    pagination: { page: 1, pageSize: 50, total: items.length, totalPages: 1 },
  }
}

function renderTab() {
  return render(<EventsTab />)
}

describe('EventsTab', () => {
  beforeEach(() => {
    hooks.useEventsPage.mockReset()
    hooks.cancelMutate.mockReset()
    hooks.dialogProps = null
    hooks.useEventsPage.mockReturnValue({ data: { pages: [page([makeEvent()])] } })
  })

  afterEach(() => {
    cleanup()
  })

  it('lista os eventos de todas as páginas consultadas', () => {
    hooks.useEventsPage.mockReturnValue({
      data: {
        pages: [
          page([makeEvent({ id: 'event-1', title: 'Assembleia do bairro' })]),
          page([makeEvent({ id: 'event-2', title: 'Mutirão do centro' })]),
        ],
      },
    })

    renderTab()

    expect(screen.getByText('Assembleia do bairro')).toBeInTheDocument()
    expect(screen.getByText('Mutirão do centro')).toBeInTheDocument()
    expect(screen.getAllByText(/10\/100 vagas/)).toHaveLength(2)
    expect(screen.getAllByText('Agendado')).toHaveLength(2)
    expect(screen.getAllByText('Assembleia')).toHaveLength(2)
  })

  it('consulta a lista com todos os eventos e 50 itens por página', () => {
    renderTab()

    expect(hooks.useEventsPage).toHaveBeenCalledWith({ period: 'all', pageSize: 50 })
  })

  it('mostra o estado vazio quando não há eventos cadastrados', () => {
    hooks.useEventsPage.mockReturnValue({ data: { pages: [page([])] } })

    renderTab()

    expect(screen.getByText('Nenhum evento cadastrado.')).toBeInTheDocument()
  })

  it('trata a ausência de dados como lista vazia', () => {
    hooks.useEventsPage.mockReturnValue({ data: undefined })

    renderTab()

    expect(screen.getByText('Nenhum evento cadastrado.')).toBeInTheDocument()
  })

  it('abre o formulário de criação ao clicar em novo evento', () => {
    renderTab()

    fireEvent.click(screen.getByRole('button', { name: 'Novo evento' }))

    expect(hooks.dialogProps).toEqual({ open: true, event: null })
    expect(screen.getByTestId('dialog-event-id')).toHaveTextContent('novo')
  })

  it('abre o formulário de edição com o evento selecionado', () => {
    renderTab()

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))

    expect(hooks.dialogProps).toEqual({ open: true, event: expect.objectContaining({ id: 'event-1' }) })
    expect(screen.getByTestId('dialog-event-id')).toHaveTextContent('event-1')
  })

  it('fecha o formulário e abre em modo de criação novamente', () => {
    renderTab()

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    expect(hooks.dialogProps?.event).not.toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Novo evento' }))
    expect(hooks.dialogProps?.event).toBeNull()
  })

  it('cancela o evento e informa o sucesso', () => {
    hooks.cancelMutate.mockImplementation((_id: string, options: { onSuccess?: () => void }) => {
      options.onSuccess?.()
    })

    renderTab()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar evento' }))

    expect(hooks.cancelMutate).toHaveBeenCalledTimes(1)
    expect(hooks.cancelMutate.mock.calls[0][0]).toBe('event-1')
    expect(screen.getByText('Cancelado')).toBeInTheDocument()
  })

  it('exibe a mensagem de erro quando o cancelamento falha', () => {
    hooks.cancelMutate.mockImplementation(
      (_id: string, options: { onError?: (error: Error) => void }) => {
        options.onError?.(new Error('Falha ao cancelar o evento'))
      },
    )

    renderTab()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar evento' }))

    expect(screen.getByText('Falha ao cancelar o evento')).toBeInTheDocument()
  })

  it('usa a mensagem genérica quando o erro não é uma instância de Error', () => {
    hooks.cancelMutate.mockImplementation(
      (_id: string, options: { onError?: (error: unknown) => void }) => {
        options.onError?.('falha inesperada')
      },
    )

    renderTab()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar evento' }))

    expect(screen.getByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
  })

  it('permite dispensar o aviso de retorno', () => {
    hooks.cancelMutate.mockImplementation((_id: string, options: { onSuccess?: () => void }) => {
      options.onSuccess?.()
    })

    renderTab()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar evento' }))
    expect(screen.getByText('Cancelado')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByText('Cancelado')).not.toBeInTheDocument()
  })

  it('confirma a mensagem de sucesso ao salvar o evento no diálogo', () => {
    renderTab()
    fireEvent.click(screen.getByRole('button', { name: 'Novo evento' }))
    fireEvent.click(screen.getByRole('button', { name: 'salvar-dialogo' }))

    expect(screen.getByText('Salvar alterações')).toBeInTheDocument()
  })

  it('não permite cancelar eventos que já estão cancelados', () => {
    hooks.useEventsPage.mockReturnValue({
      data: { pages: [page([makeEvent({ status: 'cancelled' })])] },
    })

    renderTab()

    expect(screen.getByText('Cancelado')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cancelar evento' })).not.toBeInTheDocument()
  })
})
