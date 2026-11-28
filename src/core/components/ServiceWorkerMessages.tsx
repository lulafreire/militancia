import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { addBreadcrumb } from '@/core/services/errorReporter'

/**
 * Treata as mensagens do Service Worker (P1-09).
 *
 * - `navigate`: clique em notificação push → abre a tela correspondente;
 * - `flush-offline-queue`: sincronização em segundo plano da fila offline.
 */
export function ServiceWorkerMessages() {
  const navigate = useNavigate()

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    const handleMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | undefined
      if (!data?.type) return

      if (data.type === 'navigate' && data.url) {
        addBreadcrumb({ category: 'pwa', message: `push navigation: ${data.url}` })
        navigate(data.url)
      }
    }

    navigator.serviceWorker.addEventListener('message', handleMessage)
    return () => navigator.serviceWorker.removeEventListener('message', handleMessage)
  }, [navigate])

  return null
}
