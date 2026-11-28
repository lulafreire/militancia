import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import { PasswordSection } from './PasswordSection'
const updateAvatar = vi.hoisted(() => vi.fn())
const updateProfile = vi.hoisted(() => vi.fn())
const changePassword = vi.hoisted(() => vi.fn())
const deleteAccount = vi.hoisted(() => vi.fn())
const exportPersonalData = vi.hoisted(() => vi.fn())
const fetchNotificationPreferences = vi.hoisted(() => vi.fn())
const setNotificationPreferences = vi.hoisted(() => vi.fn())

vi.mock('../services/profile.service', () => ({
  updateProfile,
  updateAvatar,
  changePassword,
  deleteAccount,
  exportPersonalData,
  fetchNotificationPreferences,
  setNotificationPreferences,
}))

function renderPassword() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <PasswordSection />
    </QueryClientProvider>,
  )
}

describe('PasswordSection', () => {
  beforeEach(() => {
    updateAvatar.mockReset()
    updateProfile.mockReset()
    changePassword.mockReset()
    deleteAccount.mockReset()
    exportPersonalData.mockReset()
    fetchNotificationPreferences.mockReset()
    setNotificationPreferences.mockReset()
    changePassword.mockResolvedValue(undefined)

    useAuthStore.setState({
      token: 'token-1',
      member: {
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
        joinedAt: '2023-02-11T12:00:00.000Z',
        onboardingCompleted: true,
      },
      isAuthenticated: true,
      sessionExpired: false,
      isValidating: false,
    })
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    useAuthStore.getState().clear()
    localStorage.clear()
  })

  it('exige a senha atual para trocar a senha', async () => {
    const user = userEvent.setup({ delay: null })
    renderPassword()

    await user.click(screen.getByRole('button', { name: 'Trocar senha' }))

    expect(await screen.findByText('Informe a senha atual')).toBeInTheDocument()
    expect(changePassword).not.toHaveBeenCalled()
  })

  it('exige uma senha nova com pelo menos 8 caracteres', async () => {
    const user = userEvent.setup({ delay: null })
    renderPassword()

    await user.type(screen.getByLabelText('Senha atual'), 'senha-antiga')
    await user.type(screen.getByLabelText('Nova senha'), '123')
    await user.type(screen.getByLabelText('Confirmar senha'), '123')
    await user.click(screen.getByRole('button', { name: 'Trocar senha' }))

    expect(
      await screen.findByText('A senha precisa de ao menos 8 caracteres'),
    ).toBeInTheDocument()
    expect(changePassword).not.toHaveBeenCalled()
  })

  it('exige que a confirmação da senha coincida', async () => {
    const user = userEvent.setup({ delay: null })
    renderPassword()

    await user.type(screen.getByLabelText('Senha atual'), 'senha-antiga')
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-123')
    await user.type(screen.getByLabelText('Confirmar senha'), 'outra-senha-123')
    await user.click(screen.getByRole('button', { name: 'Trocar senha' }))

    expect(await screen.findByText('As senhas não conferem')).toBeInTheDocument()
    expect(changePassword).not.toHaveBeenCalled()
  })

  it('troca a senha com sucesso e limpa os campos', async () => {
    const user = userEvent.setup({ delay: null })
    renderPassword()

    await user.type(screen.getByLabelText('Senha atual'), 'senha-antiga')
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-123')
    await user.type(screen.getByLabelText('Confirmar senha'), 'nova-senha-123')
    await user.click(screen.getByRole('button', { name: 'Trocar senha' }))

    expect(await screen.findByText('Senha alterada com sucesso.')).toBeInTheDocument()
    expect(changePassword).toHaveBeenCalledTimes(1)
    expect(changePassword).toHaveBeenCalledWith('m1', 'senha-antiga', 'nova-senha-123')
    expect(screen.getByLabelText('Senha atual')).toHaveValue('')
    expect(screen.getByLabelText('Nova senha')).toHaveValue('')
    expect(screen.getByLabelText('Confirmar senha')).toHaveValue('')
  })

  it('mostra o erro devolvido pela troca de senha', async () => {
    const user = userEvent.setup({ delay: null })
    changePassword.mockRejectedValue(new Error('A senha atual não confere.'))
    renderPassword()

    await user.type(screen.getByLabelText('Senha atual'), 'senha-antiga')
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-123')
    await user.type(screen.getByLabelText('Confirmar senha'), 'nova-senha-123')
    await user.click(screen.getByRole('button', { name: 'Trocar senha' }))

    expect(await screen.findByText('A senha atual não confere.')).toBeInTheDocument()
    expect(screen.queryByText('Senha alterada com sucesso.')).not.toBeInTheDocument()
  })

  it('usa a mensagem padrão quando o erro não é uma instância de Error', async () => {
    const user = userEvent.setup({ delay: null })
    changePassword.mockRejectedValue('falha')
    renderPassword()

    await user.type(screen.getByLabelText('Senha atual'), 'senha-antiga')
    await user.type(screen.getByLabelText('Nova senha'), 'nova-senha-123')
    await user.type(screen.getByLabelText('Confirmar senha'), 'nova-senha-123')
    await user.click(screen.getByRole('button', { name: 'Trocar senha' }))

    expect(await screen.findByText('A senha atual não confere.')).toBeInTheDocument()
  })
})
