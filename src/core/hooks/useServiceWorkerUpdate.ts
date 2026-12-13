import { useEffect } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { addBreadcrumb } from '@/core/services/errorReporter'

/**
 * Controle da atualização do Service Worker (P1-09).
 *
 * Com `registerType: 'prompt'`, o Service Worker novo fica em "waiting" até o
 * usuário confirmar. O hook expõe o estado e a ação de atualização.
 */
export function useServiceWorkerUpdate() {
  const {
    needRefresh,
    offlineReady,
    updateServiceWorker,
  } = useRegisterSW({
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

  // E1 — garantia de efetivação: enquanto houver uma atualização pendente,
  // quando o Service Worker novo assumir o controle (`controllerchange`) a
  // página recarrega para servir o app novo. Sem isso, o clique em "Atualizar
  // agora" podia não se concretizar (banner constante).
  useEffect(() => {
    if (!needRefresh) return
    const onControllerChange = () => window.location.reload()
    navigator.serviceWorker?.addEventListener('controllerchange', onControllerChange)
    return () => navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange)
  }, [needRefresh])

  return {
    needRefresh,
    offlineReady,
    update: () => void updateServiceWorker(true),
  }
}
