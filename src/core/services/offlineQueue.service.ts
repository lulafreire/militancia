import { apiClient } from '@/core/services/api.client'
import { addBreadcrumb } from '@/core/services/errorReporter'
import { useOfflineQueueStore, type QueuedMutation } from '@/core/stores/offlineQueue.store'

/**
 * Envio das mutações enfileiradas enquanto o app estava offline.
 * A fila é processada em ordem; falhas permanecem na fila para nova tentativa.
 */

export interface FlushResult {
  sent: number
  failed: number
  remaining: number
}

async function sendMutation(mutation: QueuedMutation): Promise<void> {
  await apiClient.request({
    method: mutation.method,
    url: mutation.url,
    ...(mutation.body === undefined ? {} : { data: mutation.body }),
  })
}

/** Processa a fila. Só deve ser chamada quando houver rede. */
export async function flushOfflineQueue(): Promise<FlushResult> {
  const store = useOfflineQueueStore.getState()
  if (store.items.length === 0) return { sent: 0, failed: 0, remaining: 0 }
  if (store.isFlushing) return { sent: 0, failed: 0, remaining: store.items.length }

  store.setFlushing(true)
  let sent = 0
  let failed = 0

  try {
    for (const mutation of [...useOfflineQueueStore.getState().items]) {
      try {
        await sendMutation(mutation)
        useOfflineQueueStore.getState().remove(mutation.id)
        sent += 1
        addBreadcrumb({
          category: 'offline-queue',
          message: `mutation enviada: ${mutation.label}`,
          level: 'info',
        })
      } catch {
        useOfflineQueueStore.getState().markAttempt(mutation.id)
        failed += 1
        // A primeira falha costuma ser de rede: interrompe para tentar depois.
        break
      }
    }
  } finally {
    useOfflineQueueStore.getState().setFlushing(false)
  }

  return { sent, failed, remaining: useOfflineQueueStore.getState().items.length }
}

/**
 * Executa uma mutação. Sem rede, a ação é enfileirada e retorna `queued`.
 * Com rede, a requisição é feita normalmente.
 */
export async function runOrQueueMutation(
  mutation: Omit<QueuedMutation, 'id' | 'createdAt' | 'attempts'>,
): Promise<'sent' | 'queued'> {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine

  if (!isOnline) {
    useOfflineQueueStore.getState().enqueue(mutation)
    return 'queued'
  }

  try {
    await sendMutation({ ...mutation, id: 'direct', createdAt: new Date().toISOString(), attempts: 0 })
    return 'sent'
  } catch (error) {
    // Erro de rede (não de validação) também entra na fila.
    const status = (error as { response?: { status?: number } })?.response?.status
    if (!status || status >= 500) {
      useOfflineQueueStore.getState().enqueue(mutation)
      return 'queued'
    }
    throw error
  }
}

/**
 * C7 — indica se o app está sem rede (mesma checagem do `runOrQueueMutation`).
 */
export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && !navigator.onLine
}

/**
 * C7 — enfileira a mutação sem tentar enviá-la.
 *
 * Usado pelos fluxos que fazem a própria chamada com rede (`feed`/`events`,
 * que precisam da resposta parseada e do modo mock) e só delegam à fila
 * quando `navigator.onLine` é `false`. Enfileirar em erro de servidor (5xx)
 * ficaria em conflito com o comportamento da C5 (erro exibido + retry manual
 * sem duplicar), por isso esses fluxos enfileiram apenas offline de verdade.
 */
export function queueMutation(
  mutation: Omit<QueuedMutation, 'id' | 'createdAt' | 'attempts'>,
): void {
  useOfflineQueueStore.getState().enqueue(mutation)
}
