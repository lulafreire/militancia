import { QueryClient } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'

// Cliente único de queries: o interceptor de 401 precisa limpar o cache fora do React.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: appConfig.query.staleTimeMs,
      retry: appConfig.query.retry,
      refetchOnWindowFocus: false,
    },
  },
})
