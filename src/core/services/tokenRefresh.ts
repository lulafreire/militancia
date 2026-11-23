import axios from 'axios'
import { appConfig } from '@/core/config/appConfig'
import { sessionSchema } from '@/core/schemas'
import { useAuthStore } from '@/core/stores/auth.store'

// Cliente isolado (sem interceptors) para renovar a sessão sem loops de 401.
const refreshClient = axios.create({
  baseURL: appConfig.apiBaseUrl,
  timeout: 15_000,
  headers: { Accept: 'application/json' },
  withCredentials: true,
})

// Estratégia de sessão: o backend deve emitir cookie httpOnly/Secure de refresh e
// devolver { token, member }. Em modo mock nunca é chamado.
export async function refreshAccessToken(): Promise<string | null> {
  const state = useAuthStore.getState()
  if (!state.token) return null

  try {
    const { data } = await refreshClient.post('/auth/refresh', {})
    const parsed = sessionSchema.safeParse(data)
    if (!parsed.success) return null
    state.setSession(parsed.data)
    return parsed.data.token
  } catch {
    return null
  }
}
