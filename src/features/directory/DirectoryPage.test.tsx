import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { DirectoryPage } from './DirectoryPage'

const fetchDirectoryMembers = vi.hoisted(() => vi.fn())

vi.mock('./services/directory.service', () => ({
  DEFAULT_DIRECTORY_PAGE_SIZE: 12,
  fetchDirectoryMembers,
}))

function renderDirectory() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  // O cartão do diretório navega para o perfil do militante.
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <DirectoryPage />
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

const member = {
  id: 'member-1',
  name: 'Membro Exemplo',
  role: 'militante' as const,
  city: 'Recife',
  state: 'PE',
  mapPrecision: 'district' as const,
  engagementPoints: 42,
  bio: 'Bio pública',
}

describe('DirectoryPage', () => {
  beforeEach(() => {
    fetchDirectoryMembers.mockReset()
  })

  afterEach(() => {
    cleanup()
  })

  it('renderiza a página e permite avançar na paginação', async () => {
    const user = userEvent.setup()
    fetchDirectoryMembers.mockResolvedValue({
      items: [member],
      pagination: { page: 1, pageSize: 12, total: 13, totalPages: 2 },
      facets: { cities: [{ city: 'Recife', state: 'PE', count: 13 }] },
    })

    renderDirectory()

    expect(await screen.findByText('Membro Exemplo')).toBeInTheDocument()
    expect(screen.getByText('13 militantes')).toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'Ir para a página 2' }))

    await vi.waitFor(() => {
      expect(fetchDirectoryMembers).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, pageSize: 12 }),
      )
    })
  })

  it('mostra estado vazio quando a página não retorna membros', async () => {
    fetchDirectoryMembers.mockResolvedValue({
      items: [],
      pagination: { page: 1, pageSize: 12, total: 0, totalPages: 0 },
      facets: { cities: [] },
    })

    renderDirectory()

    expect(await screen.findByText('Nada por aqui ainda.')).toBeInTheDocument()
  })
})
