import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'
import { useAuthStore } from '@/core/stores/auth.store'
import { addComment, createPost, fetchFeed, toggleLike } from '../services/feed.service'
import type { CreatePostInput } from '../services/feed.service'

export const feedKeys = {
  all: ['feed'] as const,
  list: (memberId: string) => ['feed', memberId] as const,
}

export function useFeed() {
  const memberId = useAuthStore((state) => state.member?.id)
  return useQuery({
    queryKey: feedKeys.list(memberId ?? 'anonymous'),
    queryFn: () => fetchFeed(memberId ?? ''),
    enabled: Boolean(memberId),
    staleTime: appConfig.query.staleTimeMs,
  })
}

export function useCreatePost() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreatePostInput) => createPost(memberId ?? '', input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: feedKeys.all })
    },
  })
}

export function useToggleLike() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (postId: string) => toggleLike(postId, memberId ?? ''),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: feedKeys.all })
    },
  })
}

export function useAddComment() {
  const memberId = useAuthStore((state) => state.member?.id)
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { postId: string; content: string }) =>
      addComment(input.postId, memberId ?? '', input.content),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: feedKeys.all })
    },
  })
}
