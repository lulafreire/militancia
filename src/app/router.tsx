import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useParams } from 'react-router-dom'
import { AppLayout } from '@/core/components/AppLayout'
import { LoadingState } from '@/core/components/LoadingState'
import { ProtectedRoute } from '@/core/components/ProtectedRoute'
import { RequireAdmin } from '@/core/components/RequireAdmin'
import { RequireGestor } from '@/core/components/RequireGestor'

// Todas as páginas são carregadas sob demanda para reduzir o JavaScript inicial.
const NotificationsPage = lazy(() =>
  import('@/features/notifications/NotificationsPage').then((module) => ({
    default: module.NotificationsPage,
  })),
)
const ChatPage = lazy(() =>
  import('@/features/chat/ChatPage').then((module) => ({ default: module.ChatPage })),
)
const LoginPage = lazy(() =>
  import('@/features/auth/LoginPage').then((module) => ({ default: module.LoginPage })),
)
const RegisterPage = lazy(() =>
  import('@/features/auth/RegisterPage').then((module) => ({ default: module.RegisterPage })),
)
const ForgotPasswordPage = lazy(() =>
  import('@/features/auth/ForgotPasswordPage').then((module) => ({
    default: module.ForgotPasswordPage,
  })),
)
const ResetPasswordPage = lazy(() =>
  import('@/features/auth/ResetPasswordPage').then((module) => ({
    default: module.ResetPasswordPage,
  })),
)
const VerifyEmailPage = lazy(() =>
  import('@/features/auth/VerifyEmailPage').then((module) => ({
    default: module.VerifyEmailPage,
  })),
)
const DirectoryPage = lazy(() =>
  import('@/features/directory/DirectoryPage').then((module) => ({
    default: module.DirectoryPage,
  })),
)
const MemberProfilePage = lazy(() =>
  import('@/features/directory/MemberProfilePage').then((module) => ({
    default: module.MemberProfilePage,
  })),
)
const NotFoundPage = lazy(() =>
  import('@/features/errors/NotFoundPage').then((module) => ({ default: module.NotFoundPage })),
)
const EventDetailPage = lazy(() =>
  import('@/features/events/EventDetailPage').then((module) => ({
    default: module.EventDetailPage,
  })),
)
const EventsPage = lazy(() =>
  import('@/features/events/EventsPage').then((module) => ({ default: module.EventsPage })),
)
const PublicRsvpPage = lazy(() =>
  import('@/features/events/PublicRsvpPage').then((module) => ({
    default: module.PublicRsvpPage,
  })),
)
const FeedPage = lazy(() =>
  import('@/features/feed/FeedPage').then((module) => ({ default: module.FeedPage })),
)
const PrivacyPage = lazy(() =>
  import('@/features/legal/PrivacyPage').then((module) => ({ default: module.PrivacyPage })),
)
const OnboardingPage = lazy(() =>
  import('@/features/onboarding/OnboardingPage').then((module) => ({
    default: module.OnboardingPage,
  })),
)
const OfflinePage = lazy(() =>
  import('@/features/offline/OfflinePage').then((module) => ({ default: module.OfflinePage })),
)
const ProfilePage = lazy(() =>
  import('@/features/profile/ProfilePage').then((module) => ({ default: module.ProfilePage })),
)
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
        <Route path="/cadastro" element={<RegisterPage />} />
        <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
        <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
        <Route path="/verificar-email" element={<VerifyEmailPage />} />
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
          <Route path="/diretorio/:memberId" element={<MemberProfilePage />} />
          {/* Hierarquia: o mapa é da organização (admin/dirigente) — o militante
              não acessa localização; o servidor também devolve 403. */}
          <Route
            path="/mapa"
            element={
              <RequireGestor>
                <MapPage />
              </RequireGestor>
            }
          />
          <Route path="/perfil" element={<ProfilePage />} />
          <Route path="/notificacoes" element={<NotificationsPage />} />
          <Route path="/chat" element={<ChatPage />} />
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
