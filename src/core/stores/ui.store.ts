import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ThemeMode } from '@/core/theme/theme'

/** Evento de instalação do PWA (beforeinstallprompt, enriquecido pelo Chrome). */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface UiState {
  themeMode: ThemeMode
  drawerOpen: boolean
  installBannerDismissed: boolean
  /** C8/PWA — evento capturado na RAIZ do app (fora da persistência). */
  installEvent: BeforeInstallPromptEvent | null
  toggleTheme: () => void
  setDrawerOpen: (open: boolean) => void
  dismissInstallBanner: () => void
  captureInstallEvent: (event: BeforeInstallPromptEvent) => void
  clearInstallEvent: () => void
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      themeMode: 'light',
      drawerOpen: false,
      installBannerDismissed: false,
      installEvent: null,
      toggleTheme: () =>
        set((state) => ({ themeMode: state.themeMode === 'light' ? 'dark' : 'light' })),
      setDrawerOpen: (open) => set({ drawerOpen: open }),
      dismissInstallBanner: () => set({ installBannerDismissed: true }),
      captureInstallEvent: (event) => set({ installEvent: event }),
      clearInstallEvent: () => set({ installEvent: null }),
    }),
    {
      name: 'militancia.ui',
      // O evento NÃO é persistido (objeto do navegador, não serializável).
      partialize: (state) => ({
        themeMode: state.themeMode,
        installBannerDismissed: state.installBannerDismissed,
      }),
    },
  ),
)
