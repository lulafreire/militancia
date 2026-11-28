import { appConfig } from '@/core/config/appConfig'
import { httpFetch } from '@/core/services/httpFetch'
import { sessionSchema } from '@/core/schemas'
import { useAuthStore } from '@/core/stores/auth.store'

// Cliente isolado (sem a lógica de refresh do apiClient) para renovar a sessão
// sem loops de 401.
const REFRESH_TIMEOUT_MS = 15_000

// Estratégia de sessão: o backend deve emitir cookie httpOnly/Secure de refresh e
// devolver { token, member }. Em modo mock nunca é chamado.
export async function refreshAccessToken(): Promise<string | null> {
  const state = useAuthStore.getState()
  if (!state.token) return null

  try {
    const { data } = await httpFetch({
      url: '/auth/refresh',
      baseUrl: appConfig.apiBaseUrl,
      method: 'POST',
      body: {},
      headers: { Accept: 'application/json' },
      timeoutMs: REFRESH_TIMEOUT_MS,
      credentials: 'include',
    })
    const parsed = sessionSchema.safeParse(data)
    if (!parsed.success) return null
    state.setSession(parsed.data)
    return parsed.data.token
  } catch {
    return null
  }
}
