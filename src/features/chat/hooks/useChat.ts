// F4 — hooks do chat (React Query).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'
import {
  createChatMessage,
  createChatThread,
  fetchChatMessages,
  fetchChatThreads,
} from '../services/chat.service'

export const chatKeys = {
  all: ['chat'] as const,
  threads: () => ['chat', 'threads'] as const,
  messages: (threadId: string) => ['chat', 'threads', threadId, 'messages'] as const,
}

/** Conversas: militante vê a própria; organização vê todas. */
export function useChatThreads() {
  return useQuery({
    queryKey: chatKeys.threads(),
    queryFn: fetchChatThreads,
    staleTime: appConfig.query.staleTimeMs,
  })
}

/** Abre o canal com a secretaria e coloca a conversa no cache. */
export function useCreateChatThread() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: createChatThread,
    onSuccess: async (thread) => {
      queryClient.setQueryData(chatKeys.threads(), [thread])
      await queryClient.invalidateQueries({ queryKey: chatKeys.threads() })
    },
  })
}

/** Mensagens de uma conversa. */
export function useChatMessages(threadId: string | undefined) {
  return useQuery({
    queryKey: chatKeys.messages(threadId ?? ''),
    queryFn: () => fetchChatMessages(threadId ?? ''),
    enabled: Boolean(threadId),
    staleTime: appConfig.query.staleTimeMs,
  })
}

/** Envia uma mensagem e atualiza a lista (mantida otimista pela invalidação). */
export function useCreateChatMessage(threadId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (content: string) => createChatMessage(threadId, content),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: chatKeys.messages(threadId) })
      await queryClient.invalidateQueries({ queryKey: chatKeys.threads() })
    },
  })
}
