import { useEffect } from 'react'
import {
  useUiStore,
  type BeforeInstallPromptEvent,
} from '@/core/stores/ui.store'

/**
 * C8/PWA — captura do `beforeinstallprompt` e oferta de instalação.
 *
 * O **ouvinte fica na raiz do app** (`useInstallPromptListener` montado em
 * `App.tsx`): o evento dispara cedo na carga — antes do AppLayout (protegido)
 * montar — e antes era perdido quando ninguém estava escutando, o que fazia o
 * banner de instalação nunca aparecer. Agora o evento vai para o store global
 * e qualquer tela oferta a instalação.
 *
 * No iOS o evento **não existe**: lá a instalação é manual (Compartilhar →
 * "Adicionar à Tela de Início") — o banner mostra essa instrução quando a
 * plataforma é iOS.
 */
export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
}

/** Ouve o `beforeinstallprompt` na raiz do app (uma única vez). */
export function useInstallPromptListener(): void {
  const capture = useUiStore((state) => state.captureInstallEvent)
  const clear = useUiStore((state) => state.clearInstallEvent)

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      // Sem preventDefault o navegador também mostra seu próprio botão de
      // instalar (omnibox no desktop); o banner do app é complementar.
      capture(event as BeforeInstallPromptEvent)
    }
    const handleInstalled = () => clear()

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [capture, clear])
}

interface InstallPromptState {
  canInstall: boolean
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unavailable'>
  dismiss: () => void
}

/** Estado de instalação para o banner (lê o evento capturado na raiz). */
export function useInstallPrompt(): InstallPromptState {
  const installEvent = useUiStore((state) => state.installEvent)
  const dismissed = useUiStore((state) => state.installBannerDismissed)
  const clearInstallEvent = useUiStore((state) => state.clearInstallEvent)

  const promptInstall = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    if (!installEvent) return 'unavailable'
    await installEvent.prompt()
    const choice = await installEvent.userChoice
    clearInstallEvent()
    return choice.outcome
  }

  return {
    canInstall: installEvent !== null && !dismissed,
    promptInstall,
    dismiss: useUiStore.getState().dismissInstallBanner,
  }
}
