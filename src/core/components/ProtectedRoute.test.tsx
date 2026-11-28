import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import { ProtectedRoute } from './ProtectedRoute'

const member = {
  id: 'member-1',
  name: 'Ana Souza',
  email: 'ana.souza@militancia.org',
  role: 'militante' as const,
  city: 'São Paulo',
  state: 'SP',
  lat: -23.5,
  lng: -46.6,
  mapPrecision: 'district' as const,
  engagementPoints: 120,
  joinedAt: '2024-01-01T12:00:00.000Z',
  onboardingCompleted: true,
}

function LoginLocation() {
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from
  return <div>Tela de login ({from ?? 'sem origem'})</div>
}

function CurrentPath() {
  const location = useLocation()
  return <span data-testid="current-path">{location.pathname}</span>
}

function renderProtected(initialPath = '/feed') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <CurrentPath />
      <Routes>
        <Route path="/login" element={<LoginLocation />} />
        <Route
          path="*"
          element={
            <ProtectedRoute>
              <Routes>
                <Route path="/feed" element={<div>Conteúdo do feed</div>} />
                <Route path="/onboarding" element={<div>Cadastro inicial</div>} />
              </Routes>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ProtectedRoute', () => {
  beforeEach(() => {
    localStorage.clear()
    useAuthStore.getState().clear()
    useAuthStore.getState().setValidating(false)
  })

  afterEach(() => {
    cleanup()
  })

  it('redireciona para o login quando não há sessão', () => {
    renderProtected('/feed')

    expect(screen.getByText('Tela de login (/feed)')).toBeInTheDocument()
    expect(screen.queryByText('Conteúdo do feed')).not.toBeInTheDocument()
  })

  it('mostra o estado de carregamento enquanto a sessão é revalidada', () => {
    useAuthStore.getState().setSession({ token: 'token-1', member })
    useAuthStore.getState().setValidating(true)

    renderProtected('/feed')

    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.queryByText('Conteúdo do feed')).not.toBeInTheDocument()
  })

  it('envia o usuário para o onboarding quando o perfil está incompleto', () => {
    useAuthStore.getState().setSession({
      token: 'token-1',
      member: { ...member, onboardingCompleted: false },
    })

    renderProtected('/feed')

    expect(screen.getByText('Cadastro inicial')).toBeInTheDocument()
    expect(screen.queryByText('Conteúdo do feed')).not.toBeInTheDocument()
    expect(screen.getByTestId('current-path')).toHaveTextContent('/onboarding')
  })

  it('mantém o usuário no onboarding quando ele já está nessa tela', () => {
    useAuthStore.getState().setSession({
      token: 'token-1',
      member: { ...member, onboardingCompleted: false },
    })

    renderProtected('/onboarding')

    expect(screen.getByText('Cadastro inicial')).toBeInTheDocument()
    expect(screen.getByTestId('current-path')).toHaveTextContent('/onboarding')
  })

  it('renderiza o conteúdo protegido para sessão válida', () => {
    useAuthStore.getState().setSession({ token: 'token-1', member })

    renderProtected('/feed')

    expect(screen.getByText('Conteúdo do feed')).toBeInTheDocument()
    expect(screen.getByTestId('current-path')).toHaveTextContent('/feed')
  })
})
