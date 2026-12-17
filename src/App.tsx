import { useMemo } from 'react'
import CssBaseline from '@mui/material/CssBaseline'
import GlobalStyles from '@mui/material/GlobalStyles'
import { ThemeProvider } from '@mui/material/styles'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { ErrorBoundary } from '@/core/components/ErrorBoundary'
import { SessionRevalidation } from '@/core/components/SessionRevalidation'
import { ServiceWorkerMessages } from '@/core/components/ServiceWorkerMessages'
import { InstallBanner } from '@/core/components/InstallBanner'
import { useInstallPromptListener } from '@/core/hooks/useInstallPrompt'
import { useServiceWorkerUpdate } from '@/core/hooks/useServiceWorkerUpdate'
import { queryClient } from '@/core/queryClient'
import { useUiStore } from '@/core/stores/ui.store'
import { createAppTheme } from '@/core/theme/theme'
import { AppRouter } from '@/app/router'

export default function App() {
  const themeMode = useUiStore((state) => state.themeMode)
  const theme = useMemo(() => createAppTheme(themeMode), [themeMode])
  // C8/PWA — registro do Service Worker + captura global do beforeinstallprompt.
  useServiceWorkerUpdate()
  useInstallPromptListener()

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider theme={theme}>
          <CssBaseline />
          <GlobalStyles
            styles={{
              // O link de atribuição do MapLibre precisa de contraste e sublinhado
              // quando aparece sobre o mapa em fundos claros ou escuros.
              '.maplibregl-ctrl-attrib .maplibregl-ctrl-attrib-inner a, .maplibregl-ctrl-attrib .maplibregl-ctrl-attrib-inner a:visited':
                {
                  color: '#005ea8',
                  textDecoration: 'underline',
                },
            }}
          />
          <BrowserRouter>
            {/* Revalida a sessão persistida (GET /auth/me) ao abrir o app. */}
            <SessionRevalidation />
            {/* Treats as mensagens do Service Worker (push e fila offline). */}
            <ServiceWorkerMessages />
            {/* E1: prompt de atualização global — inclusive no login, onde o
                usuário podia ficar preso com um Service Worker antigo. */}
            {/* C8/PWA — banner de instalação na raiz: o beforeinstallprompt dispara
                cedo (antes do AppLayout montar); capturado aqui, não se perde. */}
            <InstallBanner />
            <AppRouter />
          </BrowserRouter>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  )
}
