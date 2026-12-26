import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import type { Member, MemberSummary, PaginatedItems, Post } from '@/core/types/domain'
import type * as feedServiceModule from './services/feed.service'
import { FeedPage } from './FeedPage'

const fetchFeedPage = vi.hoisted(() => vi.fn())
const useMemberSummaries = vi.hoisted(() => vi.fn())

vi.mock('./services/feed.service', async (importOriginal) => {
  const actual = await importOriginal<typeof feedServiceModule>()
  return { ...actual, fetchFeedPage }
})

vi.mock('@/features/directory/hooks/useDirectory', () => ({ useMemberSummaries }))

interface ObserverEntry {
  isIntersecting: boolean
}

/** IntersectionObserver falso: permite disparar o scroll infinito sob demanda. */
class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = []
  readonly callback: (entries: ObserverEntry[]) => void
  observed: Element[] = []
  disconnected = false

  constructor(callback: (entries: ObserverEntry[]) => void) {
    this.callback = callback
    FakeIntersectionObserver.instances.push(this)
  }

  observe(node: Element) {
    this.observed.push(node)
  }

  unobserve() {
    /* sem necessidade no teste */
  }

  disconnect() {
    this.disconnected = true
  }

  takeRecords() {
    return []
  }
}

const member: Member = {
  id: 'member-1',
  name: 'Ana Souza',
  email: 'ana.souza@example.org',
  role: 'militante',
  city: 'Recife',
  state: 'PE',
  lat: -8.05,
  lng: -34.88,
  mapPrecision: 'district',
  engagementPoints: 42,
  joinedAt: '2024-01-10T12:00:00.000Z',
  onboardingCompleted: true,
}

const author: MemberSummary = {
  id: 'member-2',
  name: 'Carla Mendes',
  role: 'militante',
  city: 'Recife',
  state: 'PE',
  mapPrecision: 'district',
  engagementPoints: 10,
}

function makePost(overrides: Partial<Post> = {}): Post {
  return {
    id: 'post-1',
    authorId: 'member-2',
    content: 'Conteúdo da publicação',
    likes: 3,
    likedByMe: false,
    comments: [],
    createdAt: '2026-11-27T10:00:00.000Z',
    updatedAt: '2026-11-27T10:00:00.000Z',
    status: 'published',
    reportsCount: 0,
    ...overrides,
  }
}

function makePage(items: Post[], page: number, totalPages: number): PaginatedItems<Post> {
  return {
    items,
    pagination: { page, pageSize: 8, total: items.length, totalPages },
  }
}

function renderFeed() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  // MemoryRouter: o PostCard (via LinkifiedText) usa useNavigate.
  return render(
    <MemoryRouter>
      <QueryClientProvider client={queryClient}>
        <FeedPage />
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

function triggerIntersection(isIntersecting: boolean) {
  const observer = FakeIntersectionObserver.instances.at(-1)
  observer?.callback([{ isIntersecting }])
}

describe('FeedPage', () => {
  beforeEach(() => {
    FakeIntersectionObserver.instances = []
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
    fetchFeedPage.mockReset()
    useMemberSummaries.mockReset()
    useMemberSummaries.mockReturnValue({ data: { items: [author] } })
    useAuthStore.getState().setSession({ token: 'token-1', member })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    useAuthStore.getState().clear()
  })

  it('mostra o estado de carregamento enquanto o feed é buscado', () => {
    fetchFeedPage.mockReturnValue(new Promise(() => undefined))

    renderFeed()

    expect(screen.getByRole('status', { name: 'Carregando…' })).toBeInTheDocument()
  })

  it('permite tentar novamente quando o feed falha', async () => {
    const user = userEvent.setup()
    fetchFeedPage.mockRejectedValue(new Error('falha'))

    renderFeed()

    expect(await screen.findByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    await waitFor(() => expect(fetchFeedPage).toHaveBeenCalledTimes(2))
  })

  it('mostra o estado vazio quando não há publicações', async () => {
    fetchFeedPage.mockResolvedValue(makePage([], 1, 1))

    renderFeed()

    expect(await screen.findByText('Sem publicações ainda. Seja o primeiro!')).toBeInTheDocument()
  })

  it('busca por palavra-chave consulta o feed com o termo (após o debounce)', async () => {
    const user = userEvent.setup()
    fetchFeedPage.mockResolvedValue(makePage([makePost()], 1, 1))

    renderFeed()
    await screen.findByText('Conteúdo da publicação')

    await user.type(screen.getByRole('textbox', { name: 'Buscar publicações' }), 'caravana')

    await waitFor(
      () =>
        expect(fetchFeedPage).toHaveBeenCalledWith(
          'member-1',
          expect.objectContaining({ q: 'caravana', page: 1, pageSize: 8 }),
        ),
      { timeout: 2000 },
    )
  })

  it('mostra mensagem específica quando a busca não encontra nada', async () => {
    const user = userEvent.setup()
    fetchFeedPage.mockResolvedValue(makePage([], 1, 1))

    renderFeed()
    await screen.findByText('Sem publicações ainda. Seja o primeiro!')

    await user.type(screen.getByRole('textbox', { name: 'Buscar publicações' }), 'xyz')

    expect(
      await screen.findByText('Nenhuma publicação encontrada para “xyz”.', {}, { timeout: 2000 }),
    ).toBeInTheDocument()
  })

  it('o botão de limpar restaura o feed sem filtro', async () => {
    const user = userEvent.setup()
    fetchFeedPage.mockResolvedValue(makePage([makePost()], 1, 1))

    renderFeed()
    await screen.findByText('Conteúdo da publicação')

    await user.type(screen.getByRole('textbox', { name: 'Buscar publicações' }), 'caravana')
    await waitFor(
      () => expect(fetchFeedPage).toHaveBeenCalledWith('member-1', expect.objectContaining({ q: 'caravana' })),
      { timeout: 2000 },
    )

    await user.click(screen.getByRole('button', { name: 'Limpar busca' }))

    await waitFor(
      () => expect(fetchFeedPage).toHaveBeenCalledWith('member-1', expect.objectContaining({ q: '' })),
      { timeout: 2000 },
    )
  })

  it('mostra as publicações com o nome do autor do diretório', async () => {
    fetchFeedPage.mockResolvedValue(makePage([makePost()], 1, 1))

    renderFeed()

    expect(await screen.findByText('Conteúdo da publicação')).toBeInTheDocument()
    expect(screen.getByText('Carla Mendes')).toBeInTheDocument()
  })

  it('usa o nome padrão quando o autor não está no diretório', async () => {
    useMemberSummaries.mockReturnValue({ data: { items: [] } })
    fetchFeedPage.mockResolvedValue(makePage([makePost()], 1, 1))

    renderFeed()

    expect(await screen.findByText('Militante')).toBeInTheDocument()
  })

  it('carrega mais publicações ao clicar no botão', async () => {
    const user = userEvent.setup()
    fetchFeedPage
      .mockResolvedValueOnce(makePage([makePost({ id: 'post-1', content: 'Primeira publicação' })], 1, 2))
      .mockResolvedValueOnce(
        makePage([makePost({ id: 'post-2', content: 'Segunda publicação' })], 2, 2),
      )

    renderFeed()

    expect(await screen.findByText('Primeira publicação')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Carregar mais publicações' }))

    expect(await screen.findByText('Segunda publicação')).toBeInTheDocument()
    expect(fetchFeedPage).toHaveBeenLastCalledWith('member-1', { page: 2, pageSize: 8, q: '' })
  })

  it('desabilita o botão enquanto carrega mais publicações', async () => {
    const user = userEvent.setup()
    fetchFeedPage
      .mockResolvedValueOnce(makePage([makePost()], 1, 2))
      .mockReturnValueOnce(new Promise(() => undefined))

    renderFeed()

    await screen.findByText('Conteúdo da publicação')
    await user.click(screen.getByRole('button', { name: 'Carregar mais publicações' }))

    const button = await screen.findByRole('button', { name: 'Carregando mais…' })
    expect(button).toBeDisabled()
  })

  it('avisa quando o usuário chegou ao fim do feed', async () => {
    fetchFeedPage.mockResolvedValue(makePage([makePost()], 1, 1))

    renderFeed()

    expect(await screen.findByText('Você chegou ao fim do feed.')).toBeInTheDocument()
  })

  it('carrega a próxima página quando o sentinel entra na tela', async () => {
    fetchFeedPage
      .mockResolvedValueOnce(makePage([makePost({ id: 'post-1' })], 1, 2))
      .mockResolvedValueOnce(
        makePage([makePost({ id: 'post-2', content: 'Publicação da segunda página' })], 2, 2),
      )

    renderFeed()

    await screen.findByText('Conteúdo da publicação')
    await waitFor(() => expect(FakeIntersectionObserver.instances.length).toBeGreaterThan(0))
    triggerIntersection(true)

    expect(await screen.findByText('Publicação da segunda página')).toBeInTheDocument()
    expect(fetchFeedPage).toHaveBeenLastCalledWith('member-1', { page: 2, pageSize: 8, q: '' })
  })

  it('não busca mais páginas quando o sentinel não está visível', async () => {
    fetchFeedPage.mockResolvedValue(makePage([makePost()], 1, 2))

    renderFeed()

    await screen.findByText('Conteúdo da publicação')
    await waitFor(() => expect(FakeIntersectionObserver.instances.length).toBeGreaterThan(0))
    triggerIntersection(false)

    expect(fetchFeedPage).toHaveBeenCalledTimes(1)
  })
})
