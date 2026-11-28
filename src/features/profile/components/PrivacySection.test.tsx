import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import type { PersonalDataExport } from '@/core/types/domain'
import { PrivacySection } from './PrivacySection'

const updateAvatar = vi.hoisted(() => vi.fn())
const updateProfile = vi.hoisted(() => vi.fn())
const changePassword = vi.hoisted(() => vi.fn())
const deleteAccount = vi.hoisted(() => vi.fn())
const exportPersonalData = vi.hoisted(() => vi.fn())
const fetchNotificationPreferences = vi.hoisted(() => vi.fn())
const setNotificationPreferences = vi.hoisted(() => vi.fn())
const downloadTextFile = vi.hoisted(() => vi.fn())

vi.mock('../services/profile.service', () => ({
  updateProfile,
  updateAvatar,
  changePassword,
  deleteAccount,
  exportPersonalData,
  fetchNotificationPreferences,
  setNotificationPreferences,
}))

vi.mock('@/core/services/csvExport.service', () => ({ downloadTextFile }))

const exportPayload: PersonalDataExport = {
  generatedAt: '2026-11-20T12:00:00.000Z',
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
  posts: [],
  events: [],
  rsvps: [],
  engagement: [],
}

function renderPrivacy() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <PrivacySection />
    </QueryClientProvider>,
  )
}

describe('PrivacySection', () => {
  beforeEach(() => {
    updateAvatar.mockReset()
    updateProfile.mockReset()
    changePassword.mockReset()
    deleteAccount.mockReset()
    exportPersonalData.mockReset()
    fetchNotificationPreferences.mockReset()
    setNotificationPreferences.mockReset()
    downloadTextFile.mockReset()

    exportPersonalData.mockResolvedValue(exportPayload)
    deleteAccount.mockResolvedValue(undefined)

    useAuthStore.setState({
      token: 'token-1',
      member: exportPayload.member,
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

  it('exporta os dados pessoais e baixa um arquivo JSON', async () => {
    const user = userEvent.setup({ delay: null })
    renderPrivacy()

    await user.click(screen.getByRole('button', { name: 'Exportar meus dados' }))

    expect(await screen.findAllByText('Arquivo de dados gerado.')).not.toHaveLength(0)
    expect(exportPersonalData).toHaveBeenCalledTimes(1)
    expect(downloadTextFile).toHaveBeenCalledTimes(1)

    const [filename, content, mimeType] = downloadTextFile.mock.calls[0] as [
      string,
      string,
      string,
    ]
    expect(filename).toMatch(/^meus-dados-\d{4}-\d{2}-\d{2}\.json$/)
    expect(JSON.parse(content)).toEqual(exportPayload)
    expect(mimeType).toBe('application/json')
  })

  it('mostra o erro devolvido pela exportação de dados', async () => {
    const user = userEvent.setup({ delay: null })
    exportPersonalData.mockRejectedValue(new Error('Exportação indisponível'))
    renderPrivacy()

    await user.click(screen.getByRole('button', { name: 'Exportar meus dados' }))

    expect(await screen.findAllByText('Exportação indisponível')).not.toHaveLength(0)
    expect(downloadTextFile).not.toHaveBeenCalled()
  })

  it('pede confirmação antes de excluir a conta', async () => {
    const user = userEvent.setup({ delay: null })
    renderPrivacy()

    await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent('Excluir sua conta?')
    expect(deleteAccount).not.toHaveBeenCalled()
  })

  it('cancela a exclusão da conta sem apagar os dados', async () => {
    const user = userEvent.setup({ delay: null })
    renderPrivacy()

    await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(deleteAccount).not.toHaveBeenCalled()
    expect(useAuthStore.getState().member).not.toBeNull()
  })

  it('exclui a conta e encerra a sessão após a confirmação', async () => {
    const user = userEvent.setup({ delay: null })
    renderPrivacy()

    await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(
      within(dialog).getByRole('button', { name: 'Sim, excluir minha conta' }),
    )

    expect(await screen.findAllByText('Conta excluída.')).not.toHaveLength(0)
    expect(deleteAccount).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(useAuthStore.getState().member).toBeNull())
  })

  it('mostra o erro devolvido pela exclusão da conta', async () => {
    const user = userEvent.setup({ delay: null })
    deleteAccount.mockRejectedValue(new Error('Não foi possível excluir'))
    renderPrivacy()

    await user.click(screen.getByRole('button', { name: 'Excluir minha conta' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(
      within(dialog).getByRole('button', { name: 'Sim, excluir minha conta' }),
    )

    expect(await screen.findAllByText('Não foi possível excluir')).not.toHaveLength(0)
    expect(useAuthStore.getState().member).not.toBeNull()
  })

  it('desabilita as ações de LGPD quando não há sessão ativa', () => {
    useAuthStore.getState().clear()
    renderPrivacy()

    expect(screen.getByRole('button', { name: 'Exportar meus dados' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Excluir minha conta' })).toBeDisabled()
  })
})
