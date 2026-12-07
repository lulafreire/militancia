import type { ComponentProps } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import type { Event } from '@/core/types/domain'
import { EventFormDialog } from './EventFormDialog'

const hooks = vi.hoisted(() => ({
  createMutate: vi.fn(),
  updateMutate: vi.fn(),
  geocodeSearch: vi.fn(),
  geocodeClear: vi.fn(),
  geocodeResults: [] as { label: string; lat: number; lng: number }[],
}))

vi.mock('@/features/events/hooks/useEvents', () => ({
  useCreateEvent: () => ({ mutate: hooks.createMutate, isPending: false }),
  useUpdateEvent: () => ({ mutate: hooks.updateMutate, isPending: false }),
}))

vi.mock('@/core/hooks/useGeocodeSearch', () => ({
  useGeocodeSearch: () => ({
    query: '',
    setQuery: vi.fn(),
    results: hooks.geocodeResults,
    isSearching: false,
    error: null,
    search: hooks.geocodeSearch,
    clear: hooks.geocodeClear,
  }),
}))

/** Converte um ISO date-time para o formato aceito por `datetime-local`. */
function toLocalInput(iso: string): string {
  const date = new Date(iso)
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

/** O rótulo do MUI acrescenta o asterisco dos campos obrigatórios. */
function field(label: string): HTMLElement {
  return screen.getByLabelText(new RegExp(`^${label}`))
}

const existingEvent: Event = {
  id: 'event-1',
  title: 'Assembleia existente',
  description: 'Descrição do evento já cadastrado',
  address: 'Praça da Sé, São Paulo - SP',
  city: 'São Paulo',
  state: 'SP',
  lat: -23.5505,
  lng: -46.6333,
  startsAt: '2026-12-10T18:00:00.000Z',
  endsAt: '2026-12-10T20:00:00.000Z',
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  capacity: 100,
  rsvpCount: 10,
  waitlistCount: 0,
  hasWaitlist: false,
  publicToken: 'token-event-1',
  checkedIn: false,
  hasRsvp: false,
  category: 'formacao',
  imageUrl: 'https://example.org/evento.png',
  timezone: 'America/Sao_Paulo',
  recurrence: { frequency: 'weekly' },
  status: 'scheduled',
  checkInCode: 'ABCD',
}

function renderDialog(props: Partial<ComponentProps<typeof EventFormDialog>> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const onClose = vi.fn()
  const onSaved = vi.fn()

  const utils = render(
    <QueryClientProvider client={queryClient}>
      <EventFormDialog open onClose={onClose} onSaved={onSaved} {...props} />
    </QueryClientProvider>,
  )

  return { ...utils, onClose, onSaved }
}

/** Preenche o formulário sem digitar caractere a caractere (mantém o teste rápido). */
function fillValidForm() {
  fireEvent.change(field('Título'), { target: { value: 'Assembleia do bairro' } })
  fireEvent.change(field('Descrição'), { target: { value: 'Descrição completa do evento' } })
  fireEvent.change(field('Endereço'), { target: { value: 'Praça da Sé' } })
  fireEvent.change(field('Cidade'), { target: { value: 'São Paulo' } })
  fireEvent.change(field('Latitude'), { target: { value: '-23.55' } })
  fireEvent.change(field('Longitude'), { target: { value: '-46.63' } })
  fireEvent.change(field('Início'), { target: { value: '2026-12-10T18:00' } })
}

describe('EventFormDialog', () => {
  beforeEach(() => {
    hooks.createMutate.mockReset()
    hooks.updateMutate.mockReset()
    hooks.geocodeSearch.mockReset()
    hooks.geocodeClear.mockReset()
    hooks.geocodeResults.length = 0
  })

  afterEach(() => {
    cleanup()
  })

  it('não renderiza nada enquanto o diálogo está fechado', () => {
    renderDialog({ open: false })

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Novo evento' })).not.toBeInTheDocument()
  })

  it('abre o formulário de criação com os valores padrão', () => {
    renderDialog()

    expect(screen.getByRole('heading', { name: 'Novo evento' })).toBeInTheDocument()
    expect(field('Título')).toHaveValue('')
    expect(field('UF')).toHaveValue('SP')
    expect(field('Vagas')).toHaveValue(50)
    expect(field('Latitude')).toHaveValue(null)
    expect(field('Longitude')).toHaveValue(null)
    expect(field('Início')).not.toHaveValue('')
  })

  it('cria um evento com os dados preenchidos pelo administrador', async () => {
    const user = userEvent.setup({ delay: null })
    hooks.createMutate.mockImplementation((_input, options) => {
      options?.onSuccess?.()
    })

    const { onClose, onSaved } = renderDialog()
    fillValidForm()
    fireEvent.change(field('UF'), { target: { value: 'RJ' } })

    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(hooks.createMutate).toHaveBeenCalledTimes(1)
    const [payload] = hooks.createMutate.mock.calls[0]
    expect(payload).toMatchObject({
      title: 'Assembleia do bairro',
      description: 'Descrição completa do evento',
      address: 'Praça da Sé',
      city: 'São Paulo',
      state: 'RJ',
      lat: -23.55,
      lng: -46.63,
      capacity: 50,
      category: 'assembleia',
      timezone: 'America/Sao_Paulo',
    })
    expect(payload.startsAt).toBe(new Date('2026-12-10T18:00').toISOString())
    expect(payload.endsAt).toBeUndefined()
    expect(payload.imageUrl).toBeUndefined()
    expect(payload.recurrence).toBeUndefined()
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('envia a recorrência selecionada e o término do evento', async () => {
    const user = userEvent.setup({ delay: null })

    renderDialog()
    fillValidForm()
    fireEvent.change(field('Término'), {
      target: { value: '2026-12-10T21:00' },
    })
    fireEvent.change(field('URL da imagem'), { target: { value: 'https://example.org/a.png' } })
    await user.click(screen.getByRole('combobox', { name: /Repetir/ }))
    await user.click(await screen.findByRole('option', { name: 'Semanal' }))

    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    const [payload] = hooks.createMutate.mock.calls[0]
    expect(payload.endsAt).toBe(new Date('2026-12-10T21:00').toISOString())
    expect(payload.imageUrl).toBe('https://example.org/a.png')
    expect(payload.recurrence).toEqual({ frequency: 'weekly' })
  })

  it('mostra o erro de validação quando o título é curto', async () => {
    const user = userEvent.setup({ delay: null })

    renderDialog()
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByText('Informe o título do evento')).toBeInTheDocument()
    expect(hooks.createMutate).not.toHaveBeenCalled()
  })

  it('mostra o erro de validação quando o encerramento antecede o início', async () => {
    const user = userEvent.setup({ delay: null })

    renderDialog()
    fillValidForm()
    fireEvent.change(field('Término'), {
      target: { value: '2026-12-09T18:00' },
    })

    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(
      await screen.findByText('O encerramento deve ser posterior ao início'),
    ).toBeInTheDocument()
    expect(hooks.createMutate).not.toHaveBeenCalled()
  })

  it('cancelar fecha o diálogo sem salvar o evento', async () => {
    const user = userEvent.setup({ delay: null })

    const { onClose } = renderDialog()
    await user.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(hooks.createMutate).not.toHaveBeenCalled()
    expect(hooks.updateMutate).not.toHaveBeenCalled()
  })

  it('preenche o formulário com os dados do evento em edição', () => {
    renderDialog({ event: existingEvent })

    expect(screen.getByRole('heading', { name: 'Editar evento' })).toBeInTheDocument()
    expect(field('Título')).toHaveValue('Assembleia existente')
    expect(field('Descrição')).toHaveValue('Descrição do evento já cadastrado')
    expect(field('Endereço')).toHaveValue('Praça da Sé, São Paulo - SP')
    expect(field('Cidade')).toHaveValue('São Paulo')
    expect(field('UF')).toHaveValue('SP')
    expect(field('Latitude')).toHaveValue(-23.5505)
    expect(field('Longitude')).toHaveValue(-46.6333)
    expect(field('Início')).toHaveValue(toLocalInput(existingEvent.startsAt))
    expect(field('Término')).toHaveValue(toLocalInput(existingEvent.endsAt ?? ''))
    expect(field('Vagas')).toHaveValue(100)
    expect(field('URL da imagem')).toHaveValue('https://example.org/evento.png')
    expect(screen.getByRole('combobox', { name: /Categoria/ })).toHaveTextContent('Formação')
    expect(screen.getByRole('combobox', { name: /Repetir/ })).toHaveTextContent('Semanal')
  })

  it('atualiza o evento em edição com o id do evento', async () => {
    const user = userEvent.setup({ delay: null })
    hooks.updateMutate.mockImplementation((_input, options) => {
      options?.onSuccess?.()
    })

    const { onClose, onSaved } = renderDialog({ event: existingEvent })
    fireEvent.change(field('Título'), { target: { value: 'Assembleia atualizada' } })

    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(hooks.updateMutate).toHaveBeenCalledTimes(1)
    const [input] = hooks.updateMutate.mock.calls[0]
    expect(input.eventId).toBe('event-1')
    expect(input.title).toBe('Assembleia atualizada')
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('recarrega o formulário quando outro evento é editado', () => {
    const { rerender } = renderDialog({ event: existingEvent })
    expect(field('Título')).toHaveValue('Assembleia existente')

    rerender(
      <EventFormDialog
        open
        event={{ ...existingEvent, id: 'event-2', title: 'Outro evento' }}
        onClose={vi.fn()}
      />,
    )

    expect(field('Título')).toHaveValue('Outro evento')
  })

  it('ignora datas inválidas do evento ao editar', () => {
    renderDialog({ event: { ...existingEvent, startsAt: 'data-invalida' } })

    expect(field('Início')).toHaveValue('')
  })

  it('exibe a mensagem de erro devolvida pela criação', async () => {
    const user = userEvent.setup({ delay: null })
    hooks.createMutate.mockImplementation((_input, options) => {
      options?.onError?.(new Error('Falha ao salvar o evento'))
    })

    renderDialog()
    fillValidForm()
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByText('Falha ao salvar o evento')).toBeInTheDocument()
  })

  it('exibe o erro genérico quando a criação falha sem Error', async () => {
    const user = userEvent.setup({ delay: null })
    hooks.createMutate.mockImplementation((_input, options) => {
      options?.onError?.('falha inesperada')
    })

    renderDialog()
    fillValidForm()
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
  })

  it('exibe a mensagem de erro devolvida pela atualização', async () => {
    const user = userEvent.setup({ delay: null })
    hooks.updateMutate.mockImplementation((_input, options) => {
      options?.onError?.(new Error('Falha ao atualizar o evento'))
    })

    renderDialog({ event: existingEvent })
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByText('Falha ao atualizar o evento')).toBeInTheDocument()
  })

  it('busca o endereço ao pressionar Enter no campo de endereço', async () => {
    renderDialog()
    const address = field('Endereço')
    fireEvent.change(address, { target: { value: 'Praça da Sé' } })
    fireEvent.keyDown(address, { key: 'Enter' })

    expect(hooks.geocodeSearch).toHaveBeenCalledWith('Praça da Sé')
  })

  it('preenche endereço e coordenadas ao escolher um resultado da busca', async () => {
    const user = userEvent.setup({ delay: null })
    hooks.geocodeResults.push({
      label: 'Praça da Sé, Sé, São Paulo - SP',
      lat: -23.5505,
      lng: -46.6333,
    })

    renderDialog()
    fireEvent.change(field('Endereço'), { target: { value: 'Praça da Sé' } })

    const results = await screen.findByLabelText('Resultados da busca de endereço')
    expect(results).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Praça da Sé, Sé, São Paulo - SP' }))

    expect(field('Endereço')).toHaveValue('Praça da Sé, Sé, São Paulo - SP')
    expect(field('Latitude')).toHaveValue(-23.5505)
    expect(field('Longitude')).toHaveValue(-46.6333)
  })
})
