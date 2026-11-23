import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { LoadingState } from '@/core/components/LoadingState'
import { useAuthStore } from '@/core/stores/auth.store'

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, member, isValidating } = useAuthStore()
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  // Enquanto revalida a sessão, não renderiza conteúdo protegido.
  if (isValidating) {
    return <LoadingState />
  }

  if (member && !member.onboardingCompleted && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />
  }

  return <>{children}</>
}
