import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import { useUiStore } from '@/core/stores/ui.store'
import { AppLayout } from './AppLayout'

const logout = vi.hoisted(() => vi.fn())
const offlineQueue = vi.hoisted(() => ({ pending: 0, isFlushing: false, flush: vi.fn() }))

vi.mock('@/core/services/auth.service', () => ({ logout }))
vi.mock('@/core/hooks/useOfflineQueue', () => ({
  useOfflineQueue: () => offlineQueue,
}))
vi.mock('@/core/hooks/useServiceWorkerUpdate', () => ({
  useServiceWorkerUpdate: () => ({
    needRefresh: false,
    offlineReady: false,
    update: vi.fn(),
  }),
}))
vi.mock('@/features/notifications/hooks/useUnreadNotifications', () => ({
  useUnreadNotifications: () => ({ unreadCount: 0, isLoading: false }),
}))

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

const dirigente = { ...member, id: 'member-dirigente', role: 'dirigente' as const }
const admin = { ...member, id: 'member-admin', role: 'admin' as const }

function renderLayout(initialPath = '/feed') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/login" element={<div>Tela de login</div>} />
        <Route path="/" element={<AppLayout />}>
          <Route path="feed" element={<div>Conteúdo do feed</div>} />
          <Route path="eventos" element={<div>Conteúdo dos eventos</div>} />
          <Route path="diretorio" element={<div>Conteúdo do diretório</div>} />
          <Route path="mapa" element={<div>Conteúdo do mapa</div>} />
          <Route path="perfil" element={<div>Conteúdo do perfil</div>} />
          <Route path="admin" element={<div>Conteúdo administrativo</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('AppLayout', () => {
  beforeEach(() => {
    logout.mockReset()
    offlineQueue.flush.mockReset()
    offlineQueue.pending = 0
    offlineQueue.isFlushing = false
    localStorage.clear()
    useAuthStore.getState().clear()
    useUiStore.setState({ themeMode: 'light', drawerOpen: false, installBannerDismissed: false })
    useAuthStore.getState().setSession({ token: 'token-1', member })
  })

  afterEach(() => {
    cleanup()
  })

  it('mostra os links principais e esconde o acesso administrativo e o mapa para militantes', () => {
    renderLayout()

    expect(screen.getByRole('link', { name: 'Feed' })).toHaveAttribute('href', '/feed')
    expect(screen.getByRole('link', { name: 'Eventos' })).toHaveAttribute('href', '/eventos')
    expect(screen.getByRole('link', { name: 'Diretório' })).toHaveAttribute('href', '/diretorio')
    // Hierarquia: o militante não acessa a localização (mapa da organização).
    expect(screen.queryByRole('link', { name: 'Mapa' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument()
  })

  it('mostra o mapa para o dirigente e o acesso administrativo apenas para administradores', () => {
    useAuthStore.getState().setSession({ token: 'token-dirigente', member: dirigente })

    renderLayout()

    expect(screen.getByRole('link', { name: 'Mapa' })).toHaveAttribute('href', '/mapa')
    expect(screen.queryByRole('link', { name: 'Admin' })).not.toBeInTheDocument()
  })

  it('libera o acesso administrativo para administradores', () => {
    useAuthStore.getState().setSession({ token: 'token-admin', member: admin })

    renderLayout()

    expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin')
  })

  it('abre e fecha o menu móvel', async () => {
    // O drawer usa o visualizador dirigente (o militante não tem o link do mapa).
    useAuthStore.getState().setSession({ token: 'token-dirigente', member: dirigente })
    renderLayout()

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // jsdom 31 avalia as media queries do CSS como viewport desktop fixo, então
    // o botão do menu móvel está no DOM mas oculto (e elemento oculto tem nome
    // acessível vazio) — localizamos pelo aria-label e disparamos o clique
    // diretamente para exercitar o drawer (a intenção do teste permanece).
    const botaoMenu = screen
      .getAllByRole('button', { hidden: true })
      .find((botao) => botao.getAttribute('aria-label') === 'Abrir menu de navegação')
    expect(botaoMenu).toBeDefined()
    fireEvent.click(botaoMenu!)

    const drawer = await screen.findByRole('dialog')
    expect(within(drawer).getByRole('link', { name: 'Mapa' })).toHaveAttribute('href', '/mapa')
    expect(within(drawer).getByText('Ana Souza')).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    await vi.waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('navega para o perfil a partir do menu do usuário', async () => {
    const user = userEvent.setup()
    renderLayout()

    await user.click(screen.getByRole('button', { name: /^Perfil/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Perfil' }))

    expect(await screen.findByText('Conteúdo do perfil')).toBeInTheDocument()
  })

  it('encerra a sessão e redireciona para o login', async () => {
    const user = userEvent.setup()
    renderLayout()

    await user.click(screen.getByRole('button', { name: /^Perfil/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'Sair' }))

    expect(await screen.findByText('Tela de login')).toBeInTheDocument()
    expect(logout).toHaveBeenCalledTimes(1)
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
  })

  it('alterna o tema claro e escuro', async () => {
    const user = userEvent.setup()
    renderLayout()

    expect(useUiStore.getState().themeMode).toBe('light')

    await user.click(screen.getByRole('button', { name: 'Tema' }))

    expect(useUiStore.getState().themeMode).toBe('dark')
  })

  it('avisa quantas ações aguardam a conexão', () => {
    offlineQueue.pending = 3
    renderLayout()

    expect(screen.getByText('3 ações aguardando conexão')).toBeInTheDocument()
  })

  it('não mostra aviso de fila quando não há ações pendentes', () => {
    renderLayout()

    expect(screen.queryByText(/ações aguardando conexão/)).not.toBeInTheDocument()
  })
})
