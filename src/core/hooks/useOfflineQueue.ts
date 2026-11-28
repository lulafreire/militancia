import { useCallback, useEffect, useState } from 'react'
import { flushOfflineQueue } from '@/core/services/offlineQueue.service'
import { useOfflineQueueStore } from '@/core/stores/offlineQueue.store'

/**
 * Fila de mutações offline (P1-09).
 *
 * Expõe a quantidade de ações pendentes e reenvia a fila quando a conexão
 * volta (ou quando o Service Worker pede a sincronização em segundo plano).
 */
export function useOfflineQueue() {
  const items = useOfflineQueueStore((state) => state.items)
  const isFlushing = useOfflineQueueStore((state) => state.isFlushing)
  const [pending, setPending] = useState(items.length)

  useEffect(() => {
    setPending(items.length)
  }, [items.length])

  const flush = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return
    await flushOfflineQueue()
  }, [])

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
