import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import { RequireAdmin } from './RequireAdmin'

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

function renderRequireAdmin() {
  return render(
    <MemoryRouter>
      <RequireAdmin>
        <div>Painel administrativo</div>
      </RequireAdmin>
    </MemoryRouter>,
  )
}

describe('RequireAdmin', () => {
  beforeEach(() => {
    localStorage.clear()
    useAuthStore.getState().clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('renderiza o conteúdo para administradores', () => {
    useAuthStore.getState().setSession({
      token: 'token-admin',
      member: { ...member, role: 'admin' },
    })

    renderRequireAdmin()

    expect(screen.getByText('Painel administrativo')).toBeInTheDocument()
    expect(screen.queryByText('Acesso restrito a administradores.')).not.toBeInTheDocument()
  })

  it('bloqueia o acesso de militantes e coordenadores', () => {
    useAuthStore.getState().setSession({ token: 'token-1', member })

    renderRequireAdmin()

    expect(screen.getByText('Acesso restrito a administradores.')).toBeInTheDocument()
    expect(screen.queryByText('Painel administrativo')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute('href', '/feed')
  })

  it('bloqueia o acesso quando não há sessão', () => {
    renderRequireAdmin()

    expect(screen.getByText('Acesso restrito a administradores.')).toBeInTheDocument()
    expect(screen.queryByText('Painel administrativo')).not.toBeInTheDocument()
  })
})
