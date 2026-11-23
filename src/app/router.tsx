import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import { AppLayout } from '@/core/components/AppLayout'
import { LoadingState } from '@/core/components/LoadingState'
import { ProtectedRoute } from '@/core/components/ProtectedRoute'
import { RequireAdmin } from '@/core/components/RequireAdmin'
import { LoginPage } from '@/features/auth/LoginPage'
import { DirectoryPage } from '@/features/directory/DirectoryPage'
import { NotFoundPage } from '@/features/errors/NotFoundPage'
import { EventDetailPage } from '@/features/events/EventDetailPage'
import { EventsPage } from '@/features/events/EventsPage'
import { PublicRsvpPage } from '@/features/events/PublicRsvpPage'
import { FeedPage } from '@/features/feed/FeedPage'
import { PrivacyPage } from '@/features/legal/PrivacyPage'
import { OnboardingPage } from '@/features/onboarding/OnboardingPage'
import { OfflinePage } from '@/features/offline/OfflinePage'
import { ProfilePage } from '@/features/profile/ProfilePage'

// Mapa e painel são carregados sob demanda (bibliotecas pesadas: maplibre/recharts).
const MapPage = lazy(() =>
  import('@/features/map/MapPage').then((module) => ({ default: module.MapPage })),
)
const AdminPage = lazy(() =>
  import('@/features/admin/AdminPage').then((module) => ({ default: module.AdminPage })),
)

function PublicRsvpRoute() {
  const { publicToken } = useParams<{ publicToken: string }>()
  return <PublicRsvpPage publicToken={publicToken} />
}

export function AppRouter() {
  return (
    <Suspense fallback={<LoadingState minHeight={480} />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/eventos/:publicToken/publico" element={<PublicRsvpRoute />} />
        <Route path="/privacidade" element={<PrivacyPage />} />

        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route path="/" element={<Navigate to="/feed" replace />} />
          <Route path="/feed" element={<FeedPage />} />
          <Route path="/eventos" element={<EventsPage />} />
          <Route path="/eventos/:eventId" element={<EventDetailPage />} />
          <Route path="/diretorio" element={<DirectoryPage />} />
          <Route path="/mapa" element={<MapPage />} />
          <Route path="/perfil" element={<ProfilePage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route
            path="/admin"
            element={
              <RequireAdmin>
                <AdminPage />
              </RequireAdmin>
            }
          />
          <Route path="/offline" element={<OfflinePage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  )
}
