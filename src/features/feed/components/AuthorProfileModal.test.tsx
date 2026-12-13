import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { AuthorProfileModal } from './AuthorProfileModal'

const fetchMemberProfile = vi.hoisted(() => vi.fn())

vi.mock('@/features/directory/services/directory.service', () => ({
  fetchMemberProfile,
}))

function montar(props: Partial<Parameters<typeof AuthorProfileModal>[0]> = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <AuthorProfileModal
        open
        memberId="m1"
        fallbackName="Ana Souza"
        onClose={vi.fn()}
        {...props}
      />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  fetchMemberProfile.mockReset()
})

afterEach(() => {
  cleanup()
})

describe('AuthorProfileModal (E2)', () => {
  it('carrega e exibe nome, bio e localização do autor', async () => {
    fetchMemberProfile.mockResolvedValue({
      id: 'm1',
      name: 'Ana Souza',
      city: 'Recife',
      state: 'PE',
      mapPrecision: 'district',
      engagementPoints: 42,
      bio: 'Militante desde sempre.',
      joinedAt: '2026-01-15T10:00:00.000Z',
    })

    montar()

    await waitFor(() => expect(screen.getByText('Militante desde sempre.')).toBeInTheDocument())
    expect(screen.getByText('Ana Souza')).toBeInTheDocument()
    expect(screen.getByText('Recife · PE')).toBeInTheDocument()
    expect(fetchMemberProfile).toHaveBeenCalledWith('m1')
  })

  it('mostra estado de carregamento enquanto busca o perfil', () => {
    fetchMemberProfile.mockReturnValue(new Promise(() => undefined))

    montar()

    expect(screen.getByText('Carregando…')).toBeInTheDocument()
  })

  it('mostra erro com retry quando a busca falha', async () => {
    fetchMemberProfile.mockRejectedValue(new Error('fora do ar'))

    montar()

    await waitFor(() => expect(screen.getByText('Algo deu errado. Tente novamente.')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
  })

  it('não busca quando fechado', () => {
    montar({ open: false })

    expect(fetchMemberProfile).not.toHaveBeenCalled()
  })
})
