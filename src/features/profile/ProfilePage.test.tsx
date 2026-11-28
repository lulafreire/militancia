import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import { useUiStore } from '@/core/stores/ui.store'
import type { EngagementEvent, Member } from '@/core/types/domain'
import { ProfilePage } from './ProfilePage'

const updateProfile = vi.hoisted(() => vi.fn())
const updateAvatar = vi.hoisted(() => vi.fn())
const changePassword = vi.hoisted(() => vi.fn())
const deleteAccount = vi.hoisted(() => vi.fn())
const exportPersonalData = vi.hoisted(() => vi.fn())
const fetchNotificationPreferences = vi.hoisted(() => vi.fn())
const setNotificationPreferences = vi.hoisted(() => vi.fn())
const fetchEngagementHistory = vi.hoisted(() => vi.fn())
const subscribeToPush = vi.hoisted(() => vi.fn())
const unsubscribeFromPush = vi.hoisted(() => vi.fn())

vi.mock('./services/profile.service', () => ({
  updateProfile,
  updateAvatar,
  changePassword,
  deleteAccount,
  exportPersonalData,
  fetchNotificationPreferences,
  setNotificationPreferences,
}))

vi.mock('@/features/admin/services/admin.service', () => ({ fetchEngagementHistory }))

vi.mock('@/core/services/push.service', () => ({ subscribeToPush, unsubscribeFromPush }))

const member: Member = {
  id: 'm1',
  name: 'Ana Souza',
  email: 'ana.souza@militancia.org',
  role: 'coordenador',
  city: 'São Paulo',
  state: 'SP',
  lat: -23.5505,
  lng: -46.6333,
  mapPrecision: 'exact',
  engagementPoints: 320,
  bio: 'Coordenação estadual SP.',
  joinedAt: '2023-02-11T12:00:00.000Z',
  onboardingCompleted: true,
}

const history: EngagementEvent[] = [
  {
    id: 'e1',
    memberId: 'm1',
    type: 'check-in',
    occurredAt: '2026-11-20T12:00:00.000Z',
    quantity: 1,
  },
  {
    id: 'e2',
    memberId: 'm1',
    type: 'no-show',
    occurredAt: '2026-11-19T12:00:00.000Z',
    quantity: 2,
  },
]

function renderProfile() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/perfil']}>
        <Routes>
          <Route path="/perfil" element={<ProfilePage />} />
          <Route path="/onboarding" element={<div>ONBOARDING OK</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ProfilePage', () => {
  beforeEach(() => {
    updateProfile.mockReset()
    updateAvatar.mockReset()
    changePassword.mockReset()
    deleteAccount.mockReset()
    exportPersonalData.mockReset()
    fetchNotificationPreferences.mockReset()
    setNotificationPreferences.mockReset()
    fetchEngagementHistory.mockReset()
    subscribeToPush.mockReset()
    unsubscribeFromPush.mockReset()

    updateProfile.mockResolvedValue(member)
    fetchNotificationPreferences.mockResolvedValue({
      pushEnabled: false,
      updatedAt: '2026-11-20T12:00:00.000Z',
    })
    setNotificationPreferences.mockResolvedValue({
      pushEnabled: true,
      updatedAt: '2026-11-21T12:00:00.000Z',
    })
    fetchEngagementHistory.mockResolvedValue(history)
    subscribeToPush.mockResolvedValue({ subscribed: true, reason: 'mock' })

    useAuthStore.setState({
      token: 'token-1',
      member,
      isAuthenticated: true,
      sessionExpired: false,
      isValidating: false,
    })
    useUiStore.setState({ themeMode: 'light' })
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    useAuthStore.getState().clear()
    localStorage.clear()
  })

  it('mostra os dados do membro e o nível de engajamento', async () => {
    renderProfile()

    expect(screen.getByRole('heading', { name: 'Meu perfil' })).toBeInTheDocument()
    expect(await screen.findByText('Coordenação estadual SP.')).toBeInTheDocument()
    expect(screen.getByText('Coordenador(a)')).toBeInTheDocument()
    expect(screen.getByText('320')).toBeInTheDocument()
    expect(screen.getByText('Ouro')).toBeInTheDocument()
  })

  it('mostra o estado de carregamento do histórico de engajamento', () => {
    fetchEngagementHistory.mockReturnValue(new Promise(() => undefined))
    renderProfile()

    expect(screen.getByRole('status', { name: 'Carregando…' })).toBeInTheDocument()
  })

  it('mostra o histórico de engajamento com os pontos de cada evento', async () => {
    renderProfile()

    expect(await screen.findByText('Check-in')).toBeInTheDocument()
    expect(screen.getByText('Ausência')).toBeInTheDocument()
    expect(screen.getByText('+10')).toBeInTheDocument()
    expect(screen.getByText('-10')).toBeInTheDocument()
  })

  it('mostra estado vazio quando não há histórico de engajamento', async () => {
    fetchEngagementHistory.mockResolvedValue([])
    renderProfile()

    expect(await screen.findByText('Nada por aqui ainda.')).toBeInTheDocument()
  })

  it('mostra erro quando o histórico de engajamento falha', async () => {
    fetchEngagementHistory.mockRejectedValue(new Error('falha'))
    renderProfile()

    expect(await screen.findByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
  })

  it('ativa as notificações push e salva a preferência', async () => {
    const user = userEvent.setup({ delay: null })
    renderProfile()

    await user.click(await screen.findByRole('button', { name: 'Ativar notificações' }))

    expect(await screen.findByText('Notificações ativadas (modo demonstração)')).toBeInTheDocument()
    expect(subscribeToPush).toHaveBeenCalledTimes(1)
    expect(setNotificationPreferences).toHaveBeenCalledWith('m1', true)
    expect(unsubscribeFromPush).not.toHaveBeenCalled()
  })

  it('desativa as notificações push quando já estão ativas', async () => {
    const user = userEvent.setup({ delay: null })
    fetchNotificationPreferences.mockResolvedValue({
      pushEnabled: true,
      updatedAt: '2026-11-20T12:00:00.000Z',
    })
    renderProfile()

    await user.click(await screen.findByRole('button', { name: 'Desativar notificações' }))

    expect(await screen.findByText('Notificações desativadas')).toBeInTheDocument()
    expect(unsubscribeFromPush).toHaveBeenCalledTimes(1)
    expect(setNotificationPreferences).toHaveBeenCalledWith('m1', false)
    expect(subscribeToPush).not.toHaveBeenCalled()
  })

  it('informa quando a permissão de notificações é negada', async () => {
    const user = userEvent.setup({ delay: null })
    subscribeToPush.mockResolvedValue({ subscribed: false, reason: 'denied' })
    renderProfile()

    await user.click(await screen.findByRole('button', { name: 'Ativar notificações' }))

    expect(
      await screen.findByText('Permissão de notificações negada'),
    ).toBeInTheDocument()
    expect(setNotificationPreferences).not.toHaveBeenCalled()
  })

  it('informa quando o dispositivo não suporta notificações push', async () => {
    const user = userEvent.setup({ delay: null })
    subscribeToPush.mockResolvedValue({ subscribed: false, reason: 'unsupported' })
    renderProfile()

    await user.click(await screen.findByRole('button', { name: 'Ativar notificações' }))

    expect(
      await screen.findByText('Notificações não suportadas neste dispositivo'),
    ).toBeInTheDocument()
    expect(setNotificationPreferences).not.toHaveBeenCalled()
  })

  it('mostra erro quando a ativação das notificações falha', async () => {
    const user = userEvent.setup({ delay: null })
    subscribeToPush.mockRejectedValue(new Error('falha'))
    renderProfile()

    await user.click(await screen.findByRole('button', { name: 'Ativar notificações' }))

    expect(await screen.findByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
  })

  it('altera a precisão exibida no mapa', async () => {
    const user = userEvent.setup({ delay: null })
    renderProfile()

    const select = await screen.findByLabelText('Alterar precisão no mapa')
    await user.click(select)
    await user.click(await screen.findByRole('option', { name: 'Bairro' }))

    await waitFor(() => expect(updateProfile).toHaveBeenCalledTimes(1))
    expect(updateProfile).toHaveBeenCalledWith(
      'm1',
      expect.objectContaining({ mapPrecision: 'district', name: member.name }),
    )
    expect(await screen.findByText('Salvar alterações')).toBeInTheDocument()
  })

  it('mostra o erro devolvido ao alterar a precisão do mapa', async () => {
    const user = userEvent.setup({ delay: null })
    updateProfile.mockRejectedValue(new Error('Precisão inválida'))
    renderProfile()

    const select = await screen.findByLabelText('Alterar precisão no mapa')
    await user.click(select)
    await user.click(await screen.findByRole('option', { name: 'Aproximada' }))

    expect(await screen.findByText('Precisão inválida')).toBeInTheDocument()
  })

  it('alterna o tema da aplicação', async () => {
    const user = userEvent.setup({ delay: null })
    renderProfile()

    await user.click(screen.getByRole('switch', { name: 'Tema Tema' }))

    expect(useUiStore.getState().themeMode).toBe('dark')
  })

  it('navega para o onboarding ao editar o perfil', async () => {
    const user = userEvent.setup({ delay: null })
    renderProfile()

    await user.click(screen.getByRole('button', { name: 'Editar perfil' }))

    expect(await screen.findByText('ONBOARDING OK')).toBeInTheDocument()
  })

  it('não renderiza nada sem usuário autenticado', () => {
    useAuthStore.getState().clear()
    const { container } = renderProfile()

    expect(container).toBeEmptyDOMElement()
  })

  it('mostra o nível máximo de engajamento quando não há próximo nível', async () => {
    useAuthStore.setState({
      member: { ...member, engagementPoints: 1200 },
    })
    renderProfile()

    expect(
      await screen.findByLabelText('Nível máximo de engajamento alcançado'),
    ).toBeInTheDocument()
    expect(screen.getByText('Líder')).toBeInTheDocument()
  })
})
