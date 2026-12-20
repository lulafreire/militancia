import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import type { MemberSummary, Post } from '@/core/types/domain'
import { PostCard } from './PostCard'

const useToggleLike = vi.hoisted(() => vi.fn())
const useAddComment = vi.hoisted(() => vi.fn())
const useUpdatePost = vi.hoisted(() => vi.fn())
const useDeletePost = vi.hoisted(() => vi.fn())
const useReportPost = vi.hoisted(() => vi.fn())
const useMediaUrl = vi.hoisted(() => vi.fn())
const uploadPostImages = vi.hoisted(() => vi.fn())
const fetchMemberProfile = vi.hoisted(() => vi.fn())

vi.mock('../hooks/useFeed', () => ({
  useToggleLike,
  useAddComment,
  useUpdatePost,
  useDeletePost,
  useReportPost,
}))

vi.mock('@/core/hooks/useMediaUrl', () => ({ useMediaUrl }))

vi.mock('../services/feed.service', () => ({
  uploadPostImages,
}))

vi.mock('@/features/directory/services/directory.service', () => ({
  fetchMemberProfile,
}))

interface MutationOptions {
  onSuccess?: (data: unknown) => void
  onError?: (error: unknown) => void
}

interface FakeMutation {
  mutate: ReturnType<typeof vi.fn<(variables: unknown, options?: MutationOptions) => void>>
  isPending: boolean
  isError: boolean
}

function createMutation(): FakeMutation {
  return {
    mutate: vi.fn<(variables: unknown, options?: MutationOptions) => void>(),
    isPending: false,
    isError: false,
  }
}

const toggleLike = createMutation()
const addComment = createMutation()
const updatePost = createMutation()
const deletePost = createMutation()
const reportPost = createMutation()

const author: MemberSummary = {
  id: 'member-1',
  name: 'Ana Souza',
  role: 'militante',
  city: 'Recife',
  state: 'PE',
  mapPrecision: 'district',
  engagementPoints: 42,
}

const memberNames = new Map<string, string>([['member-2', 'Bruno Lima']])

function makePost(overrides: Partial<Post> = {}): Post {
  return {
    id: 'post-1',
    authorId: 'member-1',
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

interface RenderCardOptions {
  post?: Post
  currentMemberId?: string
}

function renderCard({ post = makePost(), currentMemberId = 'member-1' }: RenderCardOptions = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <PostCard post={post} author={author} memberNames={memberNames} currentMemberId={currentMemberId} />
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Ações da publicação' }))
}

describe('PostCard', () => {
  beforeEach(() => {
    const mutations = [toggleLike, addComment, updatePost, deletePost, reportPost]
    mutations.forEach((mutation) => {
      mutation.mutate.mockReset()
      mutation.isPending = false
      mutation.isError = false
    })

    useToggleLike.mockReset()
    useAddComment.mockReset()
    useUpdatePost.mockReset()
    useDeletePost.mockReset()
    useReportPost.mockReset()
    useToggleLike.mockReturnValue(toggleLike)
    useAddComment.mockReturnValue(addComment)
    useUpdatePost.mockReturnValue(updatePost)
    useDeletePost.mockReturnValue(deletePost)
    useReportPost.mockReturnValue(reportPost)

    useMediaUrl.mockReset()
    useMediaUrl.mockImplementation((src?: string) => src)
  })

  afterEach(() => {
    cleanup()
  })

  it('mostra o conteúdo, o autor e as contagens de curtidas e comentários', () => {
    renderCard()

    expect(screen.getByText('Conteúdo da publicação')).toBeInTheDocument()
    expect(screen.getByText('Ana Souza')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Curtir/ })).toHaveTextContent('3')
    expect(screen.getByRole('button', { name: /^Comentários/ })).toHaveTextContent('0')
  })

  it('indica quando a publicação já foi editada', () => {
    renderCard({ post: makePost({ editedAt: '2026-11-27T11:00:00.000Z' }) })

    expect(screen.getByText(/editado/)).toBeInTheDocument()
  })

  it('omite o conteúdo quando a publicação não tem texto', () => {
    renderCard({ post: makePost({ content: '' }) })

    expect(screen.queryByText('Conteúdo da publicação')).not.toBeInTheDocument()
  })

  it('curte a publicação', async () => {
    const user = userEvent.setup()
    renderCard()

    await user.click(screen.getByRole('button', { name: /^Curtir/ }))

    expect(toggleLike.mutate).toHaveBeenCalledWith('post-1')
  })

  it('mostra o erro de curtida e permite tentar novamente', async () => {
    const user = userEvent.setup()
    toggleLike.isError = true
    renderCard()

    expect(
      screen.getByText('Não foi possível atualizar a curtida. Tente novamente.'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(toggleLike.mutate).toHaveBeenCalledWith('post-1')
  })

  it('abre e fecha a área de comentários', async () => {
    const user = userEvent.setup()
    renderCard()

    expect(screen.queryByLabelText('Escreva um comentário…')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Comentários/ }))
    expect(screen.getByLabelText('Escreva um comentário…')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Comentários/ }))
    expect(screen.queryByLabelText('Escreva um comentário…')).not.toBeInTheDocument()
  })

  it('envia o comentário digitado', async () => {
    const user = userEvent.setup()
    renderCard()

    await user.click(screen.getByRole('button', { name: /^Comentários/ }))
    await user.type(screen.getByLabelText('Escreva um comentário…'), '  Ótimo  ')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))

    expect(addComment.mutate).toHaveBeenCalledWith(
      { postId: 'post-1', content: 'Ótimo' },
      expect.anything(),
    )
  })

  it('envia o comentário ao pressionar Enter', async () => {
    const user = userEvent.setup()
    renderCard()

    await user.click(screen.getByRole('button', { name: /^Comentários/ }))
    await user.type(screen.getByLabelText('Escreva um comentário…'), 'Bom dia{Enter}')

    expect(addComment.mutate).toHaveBeenCalledWith(
      { postId: 'post-1', content: 'Bom dia' },
      expect.anything(),
    )
  })

  it('não envia comentário em branco', async () => {
    const user = userEvent.setup()
    renderCard()

    await user.click(screen.getByRole('button', { name: /^Comentários/ }))
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled()
    await user.type(screen.getByLabelText('Escreva um comentário…'), '   ')

    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled()
    expect(addComment.mutate).not.toHaveBeenCalled()
  })

  it('limpa o campo de comentário depois de enviar com sucesso', async () => {
    const user = userEvent.setup()
    addComment.mutate.mockImplementation((_variables, options) => options?.onSuccess?.(undefined))
    renderCard()

    await user.click(screen.getByRole('button', { name: /^Comentários/ }))
    await user.type(screen.getByLabelText('Escreva um comentário…'), 'Comentário')
    await user.click(screen.getByRole('button', { name: 'Enviar' }))

    await waitFor(() => expect(screen.getByLabelText('Escreva um comentário…')).toHaveValue(''))
  })

  it('mostra o erro de comentário e permite repetir o envio', async () => {
    const user = userEvent.setup()
    addComment.isError = true
    renderCard()

    await user.click(screen.getByRole('button', { name: /^Comentários/ }))
    expect(
      screen.getByText('Não foi possível enviar o comentário. Tente novamente.'),
    ).toBeInTheDocument()

    await user.type(screen.getByLabelText('Escreva um comentário…'), 'Repetir')
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(addComment.mutate).toHaveBeenCalledWith({ postId: 'post-1', content: 'Repetir' })
  })

  it('mostra os comentários existentes com o nome do autor', async () => {
    const user = userEvent.setup()
    renderCard({
      post: makePost({
        comments: [
          {
            id: 'comment-1',
            authorId: 'member-2',
            content: 'Comentário existente',
            createdAt: '2026-11-27T10:30:00.000Z',
          },
        ],
      }),
    })

    await user.click(screen.getByRole('button', { name: /^Comentários/ }))

    expect(screen.getByText('Comentário existente')).toBeInTheDocument()
    expect(screen.getByText(/Bruno Lima/)).toBeInTheDocument()
  })

  it('usa o nome padrão para comentaristas desconhecidos', async () => {
    const user = userEvent.setup()
    renderCard({
      post: makePost({
        comments: [
          {
            id: 'comment-1',
            authorId: 'member-desconhecido',
            content: 'Comentário anônimo',
            createdAt: '2026-11-27T10:30:00.000Z',
          },
        ],
      }),
    })

    await user.click(screen.getByRole('button', { name: /^Comentários/ }))

    expect(screen.getByText(/Militante/)).toBeInTheDocument()
  })

  it('mostra as ações do autor no menu', async () => {
    const user = userEvent.setup()
    renderCard()

    await openMenu(user)

    expect(await screen.findByRole('menuitem', { name: 'Editar publicação' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Excluir publicação' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Denunciar publicação' })).toBeInTheDocument()
  })

  it('esconde as ações de autor para quem não é o autor', async () => {
    const user = userEvent.setup()
    renderCard({ currentMemberId: 'member-9' })

    await openMenu(user)

    expect(await screen.findByRole('menuitem', { name: 'Denunciar publicação' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Editar publicação' })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Excluir publicação' })).not.toBeInTheDocument()
  })

  it('edita o texto da publicação', async () => {
    const user = userEvent.setup()
    renderCard()

    await openMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Editar publicação' }))

    const dialog = await screen.findByRole('dialog')
    const textarea = within(dialog).getByRole('textbox')
    await user.clear(textarea)
    await user.type(textarea, 'Novo conteúdo')
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    expect(updatePost.mutate).toHaveBeenCalledWith(
        { postId: 'post-1', content: 'Novo conteúdo', imageUrls: [] },
        expect.anything(),
      )
  })

  it('não salva a edição quando o texto fica vazio', async () => {
    const user = userEvent.setup()
    renderCard()

    await openMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Editar publicação' }))

    const dialog = await screen.findByRole('dialog')
    await user.clear(within(dialog).getByRole('textbox'))
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    expect(updatePost.mutate).not.toHaveBeenCalled()
  })

  it('cancela a edição sem salvar', async () => {
    const user = userEvent.setup()
    renderCard()

    await openMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Editar publicação' }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    expect(updatePost.mutate).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('mostra o erro quando a edição falha', async () => {
    const user = userEvent.setup()
    updatePost.mutate.mockImplementation((_variables, options) =>
      options?.onError?.(new Error('Falha ao salvar')),
    )
    renderCard()

    await openMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Editar publicação' }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByText('Falha ao salvar')).toBeInTheDocument()
  })

  it('confirma a exclusão da publicação', async () => {
    const user = userEvent.setup()
    renderCard()

    await openMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Excluir publicação' }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Sim, excluir' }))

    expect(deletePost.mutate).toHaveBeenCalledWith('post-1', expect.anything())
  })

  it('cancela a exclusão da publicação', async () => {
    const user = userEvent.setup()
    renderCard()

    await openMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Excluir publicação' }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    expect(deletePost.mutate).not.toHaveBeenCalled()
  })

  it('confirma a exclusão com sucesso', async () => {
    const user = userEvent.setup()
    deletePost.mutate.mockImplementation((_variables, options) => options?.onSuccess?.(undefined))
    renderCard()

    await openMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Excluir publicação' }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Sim, excluir' }))

    expect(await screen.findByText('Excluir publicação')).toBeInTheDocument()
  })

  it('registra a denúncia com motivo e detalhes', async () => {
    const user = userEvent.setup()
    renderCard()

    await openMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Denunciar publicação' }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByLabelText('Motivo da denúncia'))
    await user.click(await screen.findByRole('option', { name: 'Violência ou ameaça' }))
    await user.type(within(dialog).getByLabelText('Detalhes (opcional)'), 'Ameaça explícita')
    await user.click(within(dialog).getByRole('button', { name: 'Denunciar publicação' }))

    expect(reportPost.mutate).toHaveBeenCalledWith(
      { postId: 'post-1', reason: 'violence', details: 'Ameaça explícita' },
      expect.anything(),
    )
  })

  it('registra a denúncia sem detalhes', async () => {
    const user = userEvent.setup()
    renderCard()

    await openMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Denunciar publicação' }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Denunciar publicação' }))

    expect(reportPost.mutate).toHaveBeenCalledWith(
      { postId: 'post-1', reason: 'spam', details: undefined },
      expect.anything(),
    )
  })

  it('confirma a denúncia com sucesso', async () => {
    const user = userEvent.setup()
    reportPost.mutate.mockImplementation((_variables, options) => options?.onSuccess?.(undefined))
    renderCard()

    await openMenu(user)
    await user.click(await screen.findByRole('menuitem', { name: 'Denunciar publicação' }))

    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Denunciar publicação' }))

    expect(await screen.findByText('Denúncia registrada. Obrigado por avisar.')).toBeInTheDocument()
  })

  it('amplia a imagem da publicação', async () => {
    const user = userEvent.setup()
    renderCard({ post: makePost({ imageUrls: ['https://example.org/foto.jpg'] }) })

    await user.click(screen.getByRole('button', { name: 'Ampliar foto 1' }))

    const viewer = await screen.findByRole('dialog')
    expect(within(viewer).getByAltText('Foto 1 da publicação de Ana Souza')).toBeInTheDocument()
  })

  it('fecha o visualizador de fotos', async () => {
    const user = userEvent.setup()
    renderCard({ post: makePost({ imageUrls: ['https://example.org/foto.jpg'] }) })

    await user.click(screen.getByRole('button', { name: 'Ampliar foto 1' }))
    const viewer = await screen.findByRole('dialog')
    await user.click(within(viewer).getByRole('button', { name: 'Fechar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('não mostra a imagem quando a mídia não pode ser resolvida', () => {
    useMediaUrl.mockReturnValue(undefined)
    renderCard({ post: makePost({ imageUrls: ['mock-media://1'] }) })

    expect(screen.queryByTestId('post-image')).not.toBeInTheDocument()
  })

  describe('links no conteúdo (linkify)', () => {
    const openMock = vi.fn()

    beforeEach(() => {
      openMock.mockReset()
      vi.stubGlobal('open', openMock)
    })

    afterEach(() => {
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
    })

    it('torna URLs do conteúdo clicáveis via aviso de saída', async () => {
      const user = userEvent.setup()
      renderCard({
        post: makePost({ content: 'Circula o panfleto: https://exemplo.com/panfleto' }),
      })

      const link = screen.getByRole('link', { name: 'https://exemplo.com/panfleto' })
      expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))

      // O clique nunca navega direto: mostra o aviso antifishing.
      await user.click(link)
      expect(openMock).not.toHaveBeenCalled()
      const dialog = screen.getByRole('dialog')
      expect(within(dialog).getByText('https://exemplo.com/panfleto')).toBeInTheDocument()
    })

    it('confirmando o aviso abre o link externo', async () => {
      const user = userEvent.setup()
      renderCard({ post: makePost({ content: 'https://exemplo.com/panfleto' }) })

      await user.click(screen.getByRole('link'))
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: 'Abrir link externo' }),
      )

      expect(openMock).toHaveBeenCalledWith(
        'https://exemplo.com/panfleto',
        '_blank',
        'noopener,noreferrer',
      )
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('não linka esquemas perigosos no conteúdo', () => {
      renderCard({ post: makePost({ content: 'clique javascript:alert(1)' }) })

      expect(screen.queryByRole('link')).not.toBeInTheDocument()
      expect(screen.getByText('clique javascript:alert(1)')).toBeInTheDocument()
    })

    it('link de página do próprio site (evento público) navega no app sem aviso', async () => {
      const user = userEvent.setup()
      const href = `${window.location.origin}/eventos/pub-06d4b4c2724a2a15c0bf24598f2eef5e/publico`
      renderCard({
        post: makePost({ content: `Participe do evento! ${href}` }),
      })

      const link = screen.getByRole('link', { name: href })
      expect(link).not.toHaveAttribute('target') // mesma aba, dentro do app

      await user.click(link)
      expect(openMock).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('torna URLs de comentários clicáveis', async () => {
      const user = userEvent.setup()
      renderCard({
        post: makePost({
          comments: [
            {
              id: 'comment-1',
              authorId: 'member-2',
              content: 'Estou em www.reuniao-hoje.org/confirmar',
              createdAt: '2026-11-27T11:00:00.000Z',
            },
          ],
        }),
      })

      // A área de comentários começa recolhida: expandir antes de verificar.
      await user.click(screen.getByRole('button', { name: /^Comentários/ }))

      const link = screen.getByRole('link', { name: 'www.reuniao-hoje.org/confirmar' })
      expect(link).toHaveAttribute('href', 'https://www.reuniao-hoje.org/confirmar')

      await user.click(link)
      expect(openMock).not.toHaveBeenCalled()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })
  })

    it('edita mantendo as imagens existentes e envia as URLs (E3)', async () => {
      const user = userEvent.setup()
      renderCard({
        post: makePost({ imageUrls: ['https://militancia.lulafreire.com.br/api/media/existente'] }),
      })

      await openMenu(user)
      await user.click(await screen.findByRole('menuitem', { name: 'Editar publicação' }))

      const dialog = await screen.findByRole('dialog')
      await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Remover foto' })).toBeInTheDocument())
      await expect(within(dialog).getByRole('button', { name: 'Adicionar fotos' })).toBeEnabled()

      await user.click(within(dialog).getByRole('button', { name: 'Salvar' }))

      expect(updatePost.mutate).toHaveBeenCalledWith(
        {
          postId: 'post-1',
          content: expect.any(String),
          imageUrls: ['https://militancia.lulafreire.com.br/api/media/existente'],
        },
        expect.anything(),
      )
    })

})
