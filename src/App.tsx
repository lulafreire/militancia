import { useMemo } from 'react'
import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { SessionRevalidation } from '@/core/components/SessionRevalidation'
import { queryClient } from '@/core/queryClient'
import { useUiStore } from '@/core/stores/ui.store'
import { createAppTheme } from '@/core/theme/theme'
import { AppRouter } from '@/app/router'

export default function App() {
  const themeMode = useUiStore((state) => state.themeMode)
  const theme = useMemo(() => createAppTheme(themeMode), [themeMode])

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <BrowserRouter>
          {/* Revalida a sessão persistida (GET /auth/me) ao abrir o app. */}
          <SessionRevalidation />
          <AppRouter />
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
