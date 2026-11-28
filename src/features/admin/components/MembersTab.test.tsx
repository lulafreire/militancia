import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import type { MemberSummary } from '@/core/types/domain'
import { MembersTab } from './MembersTab'

const hooks = vi.hoisted(() => ({
  useAdminMembers: vi.fn(),
  updateMutate: vi.fn(),
}))

vi.mock('../hooks/useAdminSummary', () => ({
  useAdminMembers: (query: unknown) => hooks.useAdminMembers(query),
  useUpdateMemberRole: () => ({ mutate: hooks.updateMutate, isPending: false }),
}))

// O debounce é testado em `useDebouncedValue`; aqui o filtro é aplicado direto.
vi.mock('@/core/hooks/useDebouncedValue', () => ({
  useDebouncedValue: (value: unknown) => value,
}))

function makeMember(overrides: Partial<MemberSummary> = {}): MemberSummary {
  return {
    id: 'member-1',
    name: 'Elisa Rocha',
    role: 'militante',
    city: 'Belo Horizonte',
    state: 'MG',
    mapPrecision: 'district',
    engagementPoints: 120,
    ...overrides,
  }
}

function page(items: MemberSummary[], totalPages = 1) {
  return {
    items,
    pagination: { page: 1, pageSize: 20, total: items.length, totalPages },
  }
}

describe('MembersTab', () => {
  beforeEach(() => {
    hooks.useAdminMembers.mockReset()
    hooks.updateMutate.mockReset()
    hooks.useAdminMembers.mockReturnValue({
      data: page([makeMember()]),
      isLoading: false,
      isError: false,
    })
  })

  afterEach(() => {
    cleanup()
  })

  it('lista os militantes com cidade e estado', () => {
    render(<MembersTab />)

    expect(screen.getByText('Elisa Rocha')).toBeInTheDocument()
    expect(screen.getByText('Belo Horizonte · MG')).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Papel' })).toBeInTheDocument()
  })

  it('filtra por busca e por papel', async () => {
    const user = userEvent.setup({ delay: null })

    render(<MembersTab />)
    fireEvent.change(screen.getByLabelText('Buscar militante'), { target: { value: 'Elisa' } })

    await waitFor(() =>
      expect(hooks.useAdminMembers).toHaveBeenLastCalledWith({ q: 'Elisa' }),
    )

    await user.click(screen.getByRole('combobox', { name: 'Papel' }))
    await user.click(await screen.findByRole('option', { name: 'Coordenador(a)' }))

    await waitFor(() =>
      expect(hooks.useAdminMembers).toHaveBeenLastCalledWith({ q: 'Elisa', role: 'coordenador' }),
    )
  })

  it('omite o filtro de papel quando a opção "todos" está selecionada', () => {
    render(<MembersTab />)

    expect(hooks.useAdminMembers).toHaveBeenCalledWith({ q: '' })
  })

  it('mostra o estado de carregamento enquanto busca os militantes', () => {
    hooks.useAdminMembers.mockReturnValue({ data: undefined, isLoading: true, isError: false })

    render(<MembersTab />)

    expect(screen.getByRole('status', { name: 'Carregando…' })).toBeInTheDocument()
  })

  it('mostra o erro quando a busca falha', () => {
    hooks.useAdminMembers.mockReturnValue({ data: undefined, isLoading: false, isError: true })

    render(<MembersTab />)

    expect(screen.getByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
  })

  it('informa quando não há militantes para exibir', () => {
    hooks.useAdminMembers.mockReturnValue({
      data: page([]),
      isLoading: false,
      isError: false,
    })

    render(<MembersTab />)

    expect(screen.getByText('Nada por aqui ainda.')).toBeInTheDocument()
  })

  it('altera o papel do militante selecionado', async () => {
    const user = userEvent.setup({ delay: null })
    hooks.updateMutate.mockImplementation((_input, options: { onSuccess?: () => void }) => {
      options.onSuccess?.()
    })

    render(<MembersTab />)
    await user.click(screen.getByRole('combobox', { name: 'Alterar papel' }))
    await user.click(await screen.findByRole('option', { name: 'Coordenador(a)' }))

    expect(hooks.updateMutate).toHaveBeenCalledTimes(1)
    expect(hooks.updateMutate.mock.calls[0][0]).toEqual({
      memberId: 'member-1',
      role: 'coordenador',
    })
    expect(screen.getByText('Papel atualizado para Coordenador(a).')).toBeInTheDocument()
  })

  it('exibe a mensagem de erro quando a alteração de papel falha', async () => {
    const user = userEvent.setup({ delay: null })
    hooks.updateMutate.mockImplementation(
      (_input, options: { onError?: (error: Error) => void }) => {
        options.onError?.(new Error('Falha ao alterar o papel'))
      },
    )

    render(<MembersTab />)
    await user.click(screen.getByRole('combobox', { name: 'Alterar papel' }))
    await user.click(await screen.findByRole('option', { name: 'Admin' }))

    expect(screen.getByText('Falha ao alterar o papel')).toBeInTheDocument()
  })

  it('usa a mensagem genérica quando o erro não é uma instância de Error', async () => {
    const user = userEvent.setup({ delay: null })
    hooks.updateMutate.mockImplementation(
      (_input, options: { onError?: (error: unknown) => void }) => {
        options.onError?.('falha inesperada')
      },
    )

    render(<MembersTab />)
    await user.click(screen.getByRole('combobox', { name: 'Alterar papel' }))
    await user.click(await screen.findByRole('option', { name: 'Admin' }))

    expect(screen.getByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
  })

  it('mostra a paginação quando há mais de uma página', () => {
    hooks.useAdminMembers.mockReturnValue({
      data: page([makeMember()], 3),
      isLoading: false,
      isError: false,
    })

    render(<MembersTab />)

    expect(screen.getByText('Página 1 / 3')).toBeInTheDocument()
  })
})
