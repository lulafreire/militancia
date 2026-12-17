// F4 — chat assíncrono militante ↔ secretaria (contrato v1.4.0).
import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { chatMessageSchema, chatThreadSchema } from '@/core/schemas'
import { z } from 'zod'
import type { ChatMessage, ChatThread } from '@/core/types/domain'

/** Lista as conversas: o militante vê a própria; a organização vê todas. */
export async function fetchChatThreads(): Promise<ChatThread[]> {
  if (appConfig.useMocks) {
    await delay(120)
    return []
  }
  const { data } = await apiClient.get('/chat/threads')
  return z.array(chatThreadSchema).parse(data)
}

/** Abre o canal do militante com a secretaria (idempotente). */
export async function createChatThread(): Promise<ChatThread> {
  if (appConfig.useMocks) {
    await delay(160)
    throw new Error('Chat disponível apenas em modo API')
  }
  const { data } = await apiClient.post('/chat/threads', {})
  return chatThreadSchema.parse(data)
}

/** Mensagens da conversa (mais antigas primeiro). */
export async function fetchChatMessages(threadId: string): Promise<ChatMessage[]> {
  if (appConfig.useMocks) {
    await delay(120)
    return []
  }
  const { data } = await apiClient.get(`/chat/threads/${threadId}/messages`)
  return z.array(chatMessageSchema).parse(data)
}

/** Envia uma mensagem e recebe a versão gravada. */
export async function createChatMessage(
  threadId: string,
  content: string,
): Promise<ChatMessage> {
  if (appConfig.useMocks) {
    await delay(160)
    throw new Error('Chat disponível apenas em modo API')
  }
  const { data } = await apiClient.post(`/chat/threads/${threadId}/messages`, { content })
  return chatMessageSchema.parse(data)
}
