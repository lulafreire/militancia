import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { ThemeMode } from '@/core/theme/theme'

interface UiState {
  themeMode: ThemeMode
  drawerOpen: boolean
  installBannerDismissed: boolean
  toggleTheme: () => void
  setDrawerOpen: (open: boolean) => void
  dismissInstallBanner: () => void
}

export const useUiStore = create<UiState>()(
  persist(
    (set) => ({
      themeMode: 'light',
      drawerOpen: false,
      installBannerDismissed: false,
      toggleTheme: () =>
        set((state) => ({ themeMode: state.themeMode === 'light' ? 'dark' : 'light' })),
      setDrawerOpen: (open) => set({ drawerOpen: open }),
      dismissInstallBanner: () => set({ installBannerDismissed: true }),
    }),
    {
      name: 'militancia.ui',
      partialize: (state) => ({
        themeMode: state.themeMode,
        installBannerDismissed: state.installBannerDismissed,
      }),
    },
  ),
)
