import { useMemo } from 'react'
import CssBaseline from '@mui/material/CssBaseline'
import { ThemeProvider } from '@mui/material/styles'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { appConfig } from '@/core/config/appConfig'
import { useUiStore } from '@/core/stores/ui.store'
import { createAppTheme } from '@/core/theme/theme'
import { AppRouter } from '@/app/router'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: appConfig.query.staleTimeMs,
      retry: appConfig.query.retry,
      refetchOnWindowFocus: false,
    },
  },
})

export default function App() {
  const themeMode = useUiStore((state) => state.themeMode)
  const theme = useMemo(() => createAppTheme(themeMode), [themeMode])

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <BrowserRouter>
          <AppRouter />
        </BrowserRouter>
      </ThemeProvider>
    </QueryClientProvider>
  )
}
