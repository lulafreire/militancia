import { useEffect } from 'react'
import { isUnauthorizedError } from '@/core/services/apiError'
import { fetchProfile } from '@/core/services/auth.service'
import { useAuthStore } from '@/core/stores/auth.store'

// Revalida a sessão persistida ao abrir o app (GET /auth/me).
// Erros de rede não encerram a sessão: apenas 401/403 invalidam a sessão local.
export function SessionRevalidation() {
  const token = useAuthStore((state) => state.token)
  const memberId = useAuthStore((state) => state.member?.id)

  useEffect(() => {
    if (!token || !memberId) return

    let cancelled = false
    const store = useAuthStore.getState()
    store.setValidating(true)

    void (async () => {
      try {
        const member = await fetchProfile(memberId)
        if (!cancelled) useAuthStore.getState().updateMember(member)
      } catch (error) {
        if (!cancelled && isUnauthorizedError(error)) useAuthStore.getState().expire()
      } finally {
        if (!cancelled) useAuthStore.getState().setValidating(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [token, memberId])

  return null
}
