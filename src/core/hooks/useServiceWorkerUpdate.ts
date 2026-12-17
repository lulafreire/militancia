import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { addBreadcrumb } from '@/core/services/errorReporter'

/**
 * Registro do Service Worker (P1-09).
 *
 * Com `registerType: 'autoUpdate'`, a nova versão do SW **ativa sozinha**
 * (`skipWaiting` no install) — não há mais prompt nem clique. O app em
 * execução continua no JS já carregado (a casca é network-first e os assets
 * são content-hashed, então cada visita já roda a versão nova).
 *
 * O `onNeedReload` é deliberadamente suprimido: recarregar a página sozinho
 * descartaria o que o usuário está escrevendo no meio de uma ação. O novo SW
 * assume o controle silenciosamente e a próxima visita já nasce nele.
 */
export function useServiceWorkerUpdate() {
  const { offlineReady } = useRegisterSW({
    onNeedReload() {
      // Sem reload automático — ver doc acima.
    },
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return
      // Verifica periodicamente se há uma nova versão disponível.
      window.setInterval(
        () => {
          void registration.update()
        },
        60 * 60 * 1000,
      )
    },
    onRegisterError(error) {
      addBreadcrumb({
        category: 'pwa',
        message: 'falha ao registrar o service worker',
        level: 'error',
        data: { error: String(error) },
      })
    },
  })

  useEffect(() => {
    if (offlineReady) {
      addBreadcrumb({ category: 'pwa', message: 'app pronto para uso offline' })
    }
  }, [offlineReady])

  return { offlineReady }
}
