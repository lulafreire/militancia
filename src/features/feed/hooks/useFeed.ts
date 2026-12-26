import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'
import { useAuthStore } from '@/core/stores/auth.store'
import { isOffline, queueMutation } from '@/core/services/offlineQueue.service'
import type { PaginatedItems, Post } from '@/core/types/domain'
import {
  addComment,
  createPost,
  deletePost,
  fetchFeedPage,
  reportPost,
  toggleLike,
  updatePost,
  type CreatePostInput,
} from '../services/feed.service'
import { DEFAULT_FEED_PAGE_SIZE } from '../services/feed.service'

export const feedKeys = {
  all: ['feed'] as const,
  list: (memberId: string) => ['feed', memberId] as const,
}

/** Feed paginado com scroll infinito e busca opcional por palavra-chave. */
export function useFeed(pageSize: number = DEFAULT_FEED_PAGE_SIZE, busca: string = '') {
  const memberId = useAuthStore((state) => state.member?.id)
  const termo = busca.trim()
  return useInfiniteQuery({
    queryKey: [...feedKeys.list(memberId ?? 'anonymous'), { pageSize, q: termo }],
    queryFn: ({ pageParam }) =>
      fetchFeedPage(memberId ?? '', { page: pageParam, pageSize, q: termo }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      const { page, totalPages } = lastPage.pagination
      return page < totalPages ? page + 1 : undefined
    },
    enabled: Boolean(memberId),
    staleTime: appConfig.query.staleTimeMs,
  })
}

/** Todas as publicações carregadas (achatadas). */
export function flattenFeedPages(data?: { pages: PaginatedItems<Post>[] }): Post[] {
  return (data?.pages ?? []).flatMap((page) => page.items)
}

/**
 * C7 — resultado de uma mutação com suporte à fila offline: `queued` quando a
 * ação foi enfileirada (sem rede) e será sincronizada ao voltar a conexão.
 */
export type FeedMutationResult = { queued: true }

export function useCreatePost() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: CreatePostInput): Promise<Post | FeedMutationResult> => {
      if (isOffline()) {
        queueMutation({ method: 'POST', url: '/posts', body: input, label: 'Publicar' })
        return { queued: true }
      }
      return createPost(memberId ?? '', input)
    },
    onSuccess: async (result) => {
      // Enfileirada: o feed sincroniza no flush da fila (quando a rede voltar) —
      // invalidar aqui dispararia um refetch que falharia offline.
      if ('queued' in result) return
      await queryClient.invalidateQueries({ queryKey: feedKeys.all })
    },
  })
}

/** Aplica a alteração de curtida em todas as listas de feed cacheadas. */
export function togglePostLike(posts: Post[] | undefined, postId: string): Post[] | undefined {
  return posts?.map((post) => {
    if (post.id !== postId) return post
    return {
      ...post,
      likes: Math.max(0, post.likes + (post.likedByMe ? -1 : 1)),
      likedByMe: !post.likedByMe,
    }
  })
}

/** Adiciona temporariamente um comentário ao post para resposta otimista. */
export function appendOptimisticComment(
  posts: Post[] | undefined,
  postId: string,
  comment: Post['comments'][number],
): Post[] | undefined {
  return posts?.map((post) =>
    post.id === postId ? { ...post, comments: [...post.comments, comment] } : post,
  )
}

/**
 * Atualiza uma publicação em todas as páginas do feed (paginação infinita).
 * Otimista: a lista é ajustada na hora e revertida em caso de erro.
 */
export function updatePostInPages(
  pages: PaginatedItems<Post>[] | undefined,
  postId: string,
  updater: (post: Post) => Post,
): PaginatedItems<Post>[] | undefined {
  return pages?.map((page) => ({
    ...page,
    items: page.items.map((post) => (post.id === postId ? updater(post) : post)),
  }))
}

type FeedCache = { pages: PaginatedItems<Post>[] }

function applyToFeedCache(
  cached: FeedCache | undefined,
  postId: string,
  updater: (post: Post) => Post,
): FeedCache | undefined {
  if (!cached) return cached
  const pages = updatePostInPages(cached.pages, postId, updater)
  return pages ? { ...cached, pages } : cached
}

export function useToggleLike() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (postId: string) => toggleLike(postId, memberId ?? ''),
    onMutate: async (postId) => {
      await queryClient.cancelQueries({ queryKey: feedKeys.all })
      const previous = queryClient.getQueriesData<FeedCache>({
        queryKey: feedKeys.all,
      })
      queryClient.setQueriesData<FeedCache>({ queryKey: feedKeys.all }, (cached) =>
        applyToFeedCache(cached, postId, (post) => ({
          ...post,
          likes: Math.max(0, post.likes + (post.likedByMe ? -1 : 1)),
          likedByMe: !post.likedByMe,
        })),
      )
      return { previous }
    },
    onError: (_error, _postId, context) => {
      context?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data))
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: feedKeys.all })
    },
  })
}

export function useAddComment() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: {
      postId: string
      content: string
    }): Promise<Post | FeedMutationResult> => {
      if (isOffline()) {
        // C7 — o comentário otimista do `onMutate` permanece visível até a
        // sincronização (o flush invalida o feed ao voltar a rede).
        queueMutation({
          method: 'POST',
          url: `/posts/${input.postId}/comments`,
          body: { content: input.content.trim() },
          label: 'Comentar',
        })
        return { queued: true }
      }
      return addComment(input.postId, memberId ?? '', input.content)
    },
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: feedKeys.all })
      const previous = queryClient.getQueriesData<FeedCache>({
        queryKey: feedKeys.all,
      })
      const optimisticComment = {
        id: `optimistic-${Date.now()}`,
        authorId: memberId ?? '',
        content: input.content.trim(),
        createdAt: new Date().toISOString(),
      }
      queryClient.setQueriesData<FeedCache>({ queryKey: feedKeys.all }, (cached) =>
        applyToFeedCache(cached, input.postId, (post) => ({
          ...post,
          comments: [...post.comments, optimisticComment],
        })),
      )
      return { previous, optimisticId: optimisticComment.id }
    },
    onSuccess: (result, _input, context) => {
      if ('queued' in result) return
      const updated = result as Post
      queryClient.setQueriesData<FeedCache>({ queryKey: feedKeys.all }, (cached) =>
        applyToFeedCache(cached, updated.id, () => updated),
      )
      void context
    },
    onError: (_error, _input, context) => {
      context?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data))
    },
    onSettled: async (result) => {
      // Enfileirada: sem refetch (falharia offline) — o flush sincroniza depois.
      if (result && 'queued' in result) return
      await queryClient.invalidateQueries({ queryKey: feedKeys.all })
    },
  })
}

export function useUpdatePost() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: {
      postId: string
      content: string
      imageUrls?: string[]
    }): Promise<Post | FeedMutationResult> => {
      if (isOffline()) {
        queueMutation({
          method: 'PUT',
          url: `/posts/${input.postId}`,
          body: {
            content: input.content,
            ...(input.imageUrls ? { imageUrls: input.imageUrls } : {}),
          },
          label: 'Editar publicação',
        })
        return { queued: true }
      }
      return updatePost(input.postId, memberId ?? '', {
        content: input.content,
        ...(input.imageUrls ? { imageUrls: input.imageUrls } : {}),
      })
    },
    onSuccess: async (result) => {
      if ('queued' in result) return
      await queryClient.invalidateQueries({ queryKey: feedKeys.all })
    },
  })
}

export function useDeletePost() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (postId: string) => deletePost(postId, memberId ?? ''),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: feedKeys.all })
    },
  })
}

export function useReportPost() {
  const memberId = useAuthStore((state) => state.member?.id)
  return useMutation({
    mutationFn: (input: { postId: string; reason: 'spam' | 'violence' | 'misinformation' | 'privacy' | 'other'; details?: string }) =>
      reportPost(input.postId, memberId ?? '', {
        reason: input.reason,
        ...(input.details ? { details: input.details } : {}),
      }),
  })
}
