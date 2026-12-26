import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/core/stores/auth.store'
import { useOfflineQueueStore } from '@/core/stores/offlineQueue.store'
import type { Member, PaginatedItems, Post } from '@/core/types/domain'
import type * as feedServiceModule from '../services/feed.service'
import {
  flattenFeedPages,
  useAddComment,
  useCreatePost,
  useDeletePost,
  useFeed,
  useReportPost,
  useToggleLike,
  useUpdatePost,
} from './useFeed'

const fetchFeedPage = vi.hoisted(() => vi.fn())
const createPost = vi.hoisted(() => vi.fn())
const toggleLike = vi.hoisted(() => vi.fn())
const addComment = vi.hoisted(() => vi.fn())
const updatePost = vi.hoisted(() => vi.fn())
const deletePost = vi.hoisted(() => vi.fn())
const reportPost = vi.hoisted(() => vi.fn())

vi.mock('../services/feed.service', async (importOriginal) => {
  const actual = await importOriginal<typeof feedServiceModule>()
  return {
    ...actual,
    fetchFeedPage,
    createPost,
    toggleLike,
    addComment,
    updatePost,
    deletePost,
    reportPost,
  }
})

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

const post: Post = {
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
}

interface FeedCacheShape {
  pages: PaginatedItems<Post>[]
}

function makePage(items: Post[], page: number, totalPages: number): PaginatedItems<Post> {
  return { items, pagination: { page, pageSize: 8, total: items.length, totalPages } }
}

function createClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

function createWrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

function readCache(client: QueryClient): FeedCacheShape | undefined {
  return client.getQueryData<FeedCacheShape>(['feed', 'member-1'])
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useFeed — hook de feed paginado', () => {
  beforeEach(() => {
    fetchFeedPage.mockReset()
    useAuthStore.getState().setSession({ token: 'token-1', member })
  })

  afterEach(() => {
    cleanup()
    useAuthStore.getState().clear()
  })

  it('carrega a primeira página do feed', async () => {
    fetchFeedPage.mockResolvedValue(makePage([post], 1, 2))
    const client = createClient()

    const { result } = renderHook(() => useFeed(5), { wrapper: createWrapper(client) })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(fetchFeedPage).toHaveBeenCalledWith('member-1', { page: 1, pageSize: 5, q: '' })
    expect(flattenFeedPages(result.current.data)).toHaveLength(1)
  })

  it('carrega a próxima página do feed', async () => {
    fetchFeedPage
      .mockResolvedValueOnce(makePage([post], 1, 2))
      .mockResolvedValueOnce(makePage([{ ...post, id: 'post-2' }], 2, 2))
    const client = createClient()

    const { result } = renderHook(() => useFeed(), { wrapper: createWrapper(client) })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    act(() => {
      void result.current.fetchNextPage()
    })

    await waitFor(() => expect(flattenFeedPages(result.current.data)).toHaveLength(2))
    expect(fetchFeedPage).toHaveBeenLastCalledWith('member-1', { page: 2, pageSize: 8, q: '' })
  })

  it('não busca o feed sem sessão iniciada', async () => {
    useAuthStore.getState().clear()
    const client = createClient()

    const { result } = renderHook(() => useFeed(), { wrapper: createWrapper(client) })

    await waitFor(() => expect(result.current.fetchStatus).toBe('idle'))
    expect(fetchFeedPage).not.toHaveBeenCalled()
  })

  it('achata as páginas carregadas do feed', () => {
    const pages = { pages: [makePage([post], 1, 2), makePage([{ ...post, id: 'post-2' }], 2, 2)] }

    expect(flattenFeedPages(pages)).toHaveLength(2)
  })

  it('devolve uma lista vazia quando o feed ainda não carregou', () => {
    expect(flattenFeedPages(undefined)).toEqual([])
  })
})

describe('useFeed — mutações', () => {
  beforeEach(() => {
    createPost.mockReset()
    toggleLike.mockReset()
    addComment.mockReset()
    updatePost.mockReset()
    deletePost.mockReset()
    reportPost.mockReset()
    useAuthStore.getState().setSession({ token: 'token-1', member })
  })

  afterEach(() => {
    cleanup()
    useAuthStore.getState().clear()
  })

  it('cria a publicação e invalida o cache do feed', async () => {
    createPost.mockResolvedValue(post)
    const client = createClient()
    const invalidate = vi.spyOn(client, 'invalidateQueries')

    const { result } = renderHook(() => useCreatePost(), { wrapper: createWrapper(client) })

    await act(async () => {
      await result.current.mutateAsync({ content: 'Novo post' })
    })

    expect(createPost).toHaveBeenCalledWith('member-1', { content: 'Novo post' })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['feed'] })
  })

  describe('C7 — fila offline', () => {
    beforeEach(() => {
      useOfflineQueueStore.getState().clear()
    })

    afterEach(() => {
      // Restaura `navigator.onLine` para o valor real do ambiente.
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
      useOfflineQueueStore.getState().clear()
    })

    function offline() {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
    }

    it('publicação sem rede é enfileirada (sem chamada e sem invalidar o feed)', async () => {
      offline()
      const client = createClient()
      const invalidate = vi.spyOn(client, 'invalidateQueries')

      const { result } = renderHook(() => useCreatePost(), { wrapper: createWrapper(client) })

      const resultado = await act(async () => {
        return await result.current.mutateAsync({ content: 'Post offline' })
      })

      expect(resultado).toEqual({ queued: true })
      expect(createPost).not.toHaveBeenCalled()
      expect(useOfflineQueueStore.getState().items).toHaveLength(1)
      expect(useOfflineQueueStore.getState().items[0]).toMatchObject({
        method: 'POST',
        url: '/posts',
        label: 'Publicar',
      })
      expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ['feed'] })
    })

    it('comentário sem rede é enfileirado e o comentário otimista permanece', async () => {
      offline()
      const client = createClient()
      client.setQueryData(['feed', 'member-1'], { pages: [makePage([post], 1, 1)] })

      const { result } = renderHook(() => useAddComment(), { wrapper: createWrapper(client) })

      const resultado = await act(async () => {
        return await result.current.mutateAsync({ postId: 'post-1', content: 'Comentário offline' })
      })

      expect(resultado).toEqual({ queued: true })
      expect(addComment).not.toHaveBeenCalled()
      // O comentário otimista do `onMutate` permanece no cache.
      const cached = readCache(client)
      expect(cached?.pages[0].items[0].comments).toHaveLength(1)
      expect(cached?.pages[0].items[0].comments[0].content).toBe('Comentário offline')
      expect(useOfflineQueueStore.getState().items[0]).toMatchObject({
        method: 'POST',
        url: '/posts/post-1/comments',
      })
    })

    it('edição sem rede é enfileirada com o corpo completo', async () => {
      offline()
      const client = createClient()

      const { result } = renderHook(() => useUpdatePost(), { wrapper: createWrapper(client) })

      const resultado = await act(async () => {
        return await result.current.mutateAsync({
          postId: 'post-1',
          content: 'Texto novo',
          imageUrls: ['https://exemplo.com/foto.jpg'],
        })
      })

      expect(resultado).toEqual({ queued: true })
      expect(updatePost).not.toHaveBeenCalled()
      expect(useOfflineQueueStore.getState().items[0]).toMatchObject({
        method: 'PUT',
        url: '/posts/post-1',
        body: { content: 'Texto novo', imageUrls: ['https://exemplo.com/foto.jpg'] },
        label: 'Editar publicação',
      })
    })
  })

  it('aplica a curtida de forma otimista', async () => {
    const pending = deferred<Post>()
    toggleLike.mockReturnValue(pending.promise)
    const client = createClient()
    client.setQueryData(['feed', 'member-1'], { pages: [makePage([post], 1, 1)] })

    const { result } = renderHook(() => useToggleLike(), { wrapper: createWrapper(client) })

    act(() => {
      result.current.mutate('post-1')
    })

    await waitFor(() => {
      const cached = readCache(client)
      expect(cached?.pages[0].items[0].likes).toBe(4)
      expect(cached?.pages[0].items[0].likedByMe).toBe(true)
    })
  })

  it('reverte a curtida quando a mutação falha', async () => {
    const pending = deferred<Post>()
    toggleLike.mockReturnValue(pending.promise)
    const client = createClient()
    client.setQueryData(['feed', 'member-1'], { pages: [makePage([post], 1, 1)] })

    const { result } = renderHook(() => useToggleLike(), { wrapper: createWrapper(client) })

    act(() => {
      result.current.mutate('post-1')
    })
    await waitFor(() => expect(readCache(client)?.pages[0].items[0].likes).toBe(4))

    await act(async () => {
      pending.reject(new Error('falha'))
      await pending.promise.catch(() => undefined)
    })

    await waitFor(() => {
      const cached = readCache(client)
      expect(cached?.pages[0].items[0].likes).toBe(3)
      expect(cached?.pages[0].items[0].likedByMe).toBe(false)
    })
  })

  it('adiciona o comentário de forma otimista', async () => {
    const pending = deferred<Post>()
    addComment.mockReturnValue(pending.promise)
    const client = createClient()
    client.setQueryData(['feed', 'member-1'], { pages: [makePage([post], 1, 1)] })

    const { result } = renderHook(() => useAddComment(), { wrapper: createWrapper(client) })

    act(() => {
      result.current.mutate({ postId: 'post-1', content: 'Comentário' })
    })

    await waitFor(() => {
      const cached = readCache(client)
      expect(cached?.pages[0].items[0].comments).toHaveLength(1)
      expect(cached?.pages[0].items[0].comments[0].content).toBe('Comentário')
    })
    expect(addComment).toHaveBeenCalledWith('post-1', 'member-1', 'Comentário')
  })

  it('substitui o comentário otimista pelo retorno do servidor', async () => {
    const updated: Post = {
      ...post,
      comments: [
        {
          id: 'comment-1',
          authorId: 'member-1',
          content: 'Comentário',
          createdAt: '2026-11-27T11:00:00.000Z',
        },
      ],
    }
    addComment.mockResolvedValue(updated)
    const client = createClient()
    client.setQueryData(['feed', 'member-1'], { pages: [makePage([post], 1, 1)] })

    const { result } = renderHook(() => useAddComment(), { wrapper: createWrapper(client) })

    await act(async () => {
      await result.current.mutateAsync({ postId: 'post-1', content: 'Comentário' })
    })

    await waitFor(() => {
      const cached = readCache(client)
      expect(cached?.pages[0].items[0].comments).toHaveLength(1)
      expect(cached?.pages[0].items[0].comments[0].id).toBe('comment-1')
    })
  })

  it('reverte o comentário quando a mutação falha', async () => {
    const pending = deferred<Post>()
    addComment.mockReturnValue(pending.promise)
    const client = createClient()
    client.setQueryData(['feed', 'member-1'], { pages: [makePage([post], 1, 1)] })

    const { result } = renderHook(() => useAddComment(), { wrapper: createWrapper(client) })

    act(() => {
      result.current.mutate({ postId: 'post-1', content: 'Comentário' })
    })
    await waitFor(() => expect(readCache(client)?.pages[0].items[0].comments).toHaveLength(1))

    await act(async () => {
      pending.reject(new Error('falha'))
      await pending.promise.catch(() => undefined)
    })

    await waitFor(() => expect(readCache(client)?.pages[0].items[0].comments).toHaveLength(0))
  })

  it('atualiza a publicação e invalida o cache do feed', async () => {
    updatePost.mockResolvedValue({ ...post, content: 'Editado' })
    const client = createClient()
    const invalidate = vi.spyOn(client, 'invalidateQueries')

    const { result } = renderHook(() => useUpdatePost(), { wrapper: createWrapper(client) })

    await act(async () => {
      await result.current.mutateAsync({ postId: 'post-1', content: 'Editado' })
    })

    expect(updatePost).toHaveBeenCalledWith('post-1', 'member-1', { content: 'Editado' })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['feed'] })
  })

  it('envia as fotos ao atualizar a publicação', async () => {
    updatePost.mockResolvedValue(post)
    const client = createClient()

    const { result } = renderHook(() => useUpdatePost(), { wrapper: createWrapper(client) })

    await act(async () => {
      await result.current.mutateAsync({
        postId: 'post-1',
        content: 'Editado',
        imageUrls: ['https://cdn.example.org/foto.webp'],
      })
    })

    expect(updatePost).toHaveBeenCalledWith('post-1', 'member-1', {
      content: 'Editado',
      imageUrls: ['https://cdn.example.org/foto.webp'],
    })
  })

  it('exclui a publicação e invalida o cache do feed', async () => {
    deletePost.mockResolvedValue(undefined)
    const client = createClient()
    const invalidate = vi.spyOn(client, 'invalidateQueries')

    const { result } = renderHook(() => useDeletePost(), { wrapper: createWrapper(client) })

    await act(async () => {
      await result.current.mutateAsync('post-1')
    })

    expect(deletePost).toHaveBeenCalledWith('post-1', 'member-1')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['feed'] })
  })

  it('registra a denúncia com detalhes', async () => {
    reportPost.mockResolvedValue({
      id: 'report-1',
      targetType: 'post',
      targetId: 'post-1',
      reporterId: 'member-1',
      reason: 'spam',
      details: 'Publicação repetida',
      status: 'open',
      createdAt: '2026-11-27T11:00:00.000Z',
    })
    const client = createClient()

    const { result } = renderHook(() => useReportPost(), { wrapper: createWrapper(client) })

    await act(async () => {
      await result.current.mutateAsync({
        postId: 'post-1',
        reason: 'spam',
        details: 'Publicação repetida',
      })
    })

    expect(reportPost).toHaveBeenCalledWith('post-1', 'member-1', {
      reason: 'spam',
      details: 'Publicação repetida',
    })
  })

  it('registra a denúncia sem detalhes', async () => {
    reportPost.mockResolvedValue({
      id: 'report-2',
      targetType: 'post',
      targetId: 'post-1',
      reporterId: 'member-1',
      reason: 'other',
      status: 'open',
      createdAt: '2026-11-27T11:00:00.000Z',
    })
    const client = createClient()

    const { result } = renderHook(() => useReportPost(), { wrapper: createWrapper(client) })

    await act(async () => {
      await result.current.mutateAsync({ postId: 'post-1', reason: 'other' })
    })

    expect(reportPost).toHaveBeenCalledWith('post-1', 'member-1', { reason: 'other' })
  })
})
