import axios, { type InternalAxiosRequestConfig } from 'axios'
import { appConfig } from '@/core/config/appConfig'
import { queryClient } from '@/core/queryClient'
import { refreshAccessToken } from '@/core/services/tokenRefresh'
import { useAuthStore } from '@/core/stores/auth.store'

// Cliente HTTP central. Em modo mock não é usado; fica pronto para a API real.
export const apiClient = axios.create({
  baseURL: appConfig.apiBaseUrl,
  timeout: 15_000,
  headers: { Accept: 'application/json' },
  // Cookies httpOnly (access/refresh) do backend chegam automaticamente.
  withCredentials: true,
})

apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

interface RetriableRequest extends InternalAxiosRequestConfig {
  _retry?: boolean
}

function isAuthEndpoint(url?: string): boolean {
  if (!url) return false
  return (
    url.includes('/auth/login') || url.includes('/auth/refresh') || url.includes('/auth/logout')
  )
}

// Encerra a sessão local e limpa o cache (chamado quando o 401 não pode ser recuperado).
export function endSession(): void {
  useAuthStore.getState().expire()
  queryClient.clear()
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!axios.isAxiosError(error) || error.response?.status !== 401) {
      return Promise.reject(error)
    }

    const original = error.config as RetriableRequest | undefined
    const authEndpoint = isAuthEndpoint(original?.url)

    // Login/refresh não devem disparar logout nem nova tentativa.
    if (authEndpoint) return Promise.reject(error)

    if (!original || original._retry) {
      endSession()
      return Promise.reject(error)
    }

    // Tenta renovar a sessão uma única vez antes de encerrá-la.
    original._retry = true
    const token = await refreshAccessToken()
    if (!token) {
      endSession()
      return Promise.reject(error)
    }

    original.headers.Authorization = `Bearer ${token}`
    return apiClient(original)
  },
)

export async function delay(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}
