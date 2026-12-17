import { useCallback, useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { flushOfflineQueue } from '@/core/services/offlineQueue.service'
import { useOfflineQueueStore } from '@/core/stores/offlineQueue.store'

/**
 * Fila de mutações offline (P1-09).
 *
 * Expõe a quantidade de ações pendentes e reenvia a fila quando a conexão
 * volta (ou quando o Service Worker pede a sincronização em segundo plano).
 *
 * C7 — ao sincronizar com sucesso, invalida as consultas afetadas (feed e
 * eventos): as ações enfileiradas offline passam a aparecer na tela sem que o
 * usuário precise recarregar.
 */
export function useOfflineQueue() {
  const queryClient = useQueryClient()
  const items = useOfflineQueueStore((state) => state.items)
  const isFlushing = useOfflineQueueStore((state) => state.isFlushing)
  const [pending, setPending] = useState(items.length)

  useEffect(() => {
    setPending(items.length)
  }, [items.length])

  const flush = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return
    const resultado = await flushOfflineQueue()
    if (resultado.sent > 0) {
      // As mutações enfileiradas pertencem ao feed (publicações, comentários)
      // e aos eventos (RSVP): recarrega o estado real do servidor.
      await queryClient.invalidateQueries({ queryKey: ['feed'] })
      await queryClient.invalidateQueries({ queryKey: ['events'] })
    }
  }, [queryClient])

  useEffect(() => {
    const handleOnline = () => void flush()
    const handleMessage = (event: MessageEvent) => {
      if ((event.data as { type?: string })?.type === 'flush-offline-queue') {
        void flush()
      }
    }

    window.addEventListener('online', handleOnline)
    navigator.serviceWorker?.addEventListener('message', handleMessage)
    return () => {
      window.removeEventListener('online', handleOnline)
      navigator.serviceWorker?.removeEventListener('message', handleMessage)
    }
  }, [flush])

  return { pending, isFlushing, flush }
}
