import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/core/stores/auth.store'
import type { Member, NotificationPreferences } from '@/core/types/domain'
import {
  profileKeys,
  useChangePassword,
  useDeleteAccount,
  useEngagementHistory,
  useExportPersonalData,
  useNotificationPreferences,
  useSetNotificationPreferences,
  useUpdateAvatar,
  useUpdateProfile,
} from './useProfile'

const updateProfile = vi.hoisted(() => vi.fn())
const updateAvatar = vi.hoisted(() => vi.fn())
const changePassword = vi.hoisted(() => vi.fn())
const deleteAccount = vi.hoisted(() => vi.fn())
const exportPersonalData = vi.hoisted(() => vi.fn())
const fetchNotificationPreferences = vi.hoisted(() => vi.fn())
const setNotificationPreferences = vi.hoisted(() => vi.fn())
const fetchEngagementHistory = vi.hoisted(() => vi.fn())

vi.mock('../services/profile.service', () => ({
  updateProfile,
  updateAvatar,
  changePassword,
  deleteAccount,
  exportPersonalData,
  fetchNotificationPreferences,
  setNotificationPreferences,
}))

vi.mock('@/features/admin/services/admin.service', () => ({ fetchEngagementHistory }))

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
  joinedAt: '2023-02-11T12:00:00.000Z',
  onboardingCompleted: true,
}

const preferences: NotificationPreferences = {
  pushEnabled: false,
  updatedAt: '2026-11-20T12:00:00.000Z',
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  }

  return { queryClient, Wrapper }
}

describe('useProfile', () => {
  beforeEach(() => {
    updateProfile.mockReset()
    updateAvatar.mockReset()
    changePassword.mockReset()
    deleteAccount.mockReset()
    exportPersonalData.mockReset()
    fetchNotificationPreferences.mockReset()
    setNotificationPreferences.mockReset()
    fetchEngagementHistory.mockReset()

    updateProfile.mockResolvedValue(member)
    updateAvatar.mockResolvedValue(member)
    changePassword.mockResolvedValue(undefined)
    deleteAccount.mockResolvedValue(undefined)
    exportPersonalData.mockResolvedValue({
      generatedAt: '2026-11-20T12:00:00.000Z',
      member,
      posts: [],
      events: [],
      rsvps: [],
      engagement: [],
    })
    fetchNotificationPreferences.mockResolvedValue(preferences)
    setNotificationPreferences.mockResolvedValue(preferences)
    fetchEngagementHistory.mockResolvedValue([])

    useAuthStore.setState({
      token: 'token-1',
      member,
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

  it('expõe as chaves de cache do perfil', () => {
    expect(profileKeys.history('m1')).toEqual(['profile', 'engagement', 'm1'])
    expect(profileKeys.notifications('m1')).toEqual(['profile', 'notifications', 'm1'])
  })

  it('atualiza o perfil e invalida as listagens dependentes', async () => {
    const { queryClient, Wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useUpdateProfile(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({
        memberId: 'm1',
        input: {
          name: 'Ana Souza',
          city: 'São Paulo',
          state: 'SP',
          lat: -23.5505,
          lng: -46.6333,
          mapPrecision: 'approx',
        },
      })
    })

    expect(updateProfile).toHaveBeenCalledWith('m1', expect.objectContaining({ name: 'Ana Souza' }))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['directory'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['members'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['admin'] })
  })

  it('atualiza a foto e invalida diretório e membros', async () => {
    const { queryClient, Wrapper } = createWrapper()
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    const { result } = renderHook(() => useUpdateAvatar(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({ memberId: 'm1', dataUrl: 'data:image/png;base64,AAA' })
    })

    expect(updateAvatar).toHaveBeenCalledWith('m1', 'data:image/png;base64,AAA')
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['directory'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['members'] })
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ['admin'] })
  })

  it('troca a senha usando o membro da sessão', async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useChangePassword(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync({
        memberId: 'm1',
        currentPassword: 'senha-antiga',
        password: 'nova-senha-123',
      })
    })

    expect(changePassword).toHaveBeenCalledWith('m1', 'senha-antiga', 'nova-senha-123')
  })

  it('exporta os dados do membro autenticado', async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useExportPersonalData(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync()
    })

    expect(exportPersonalData).toHaveBeenCalledWith('m1')
  })

  it('exclui a conta do membro autenticado', async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useDeleteAccount(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync()
    })

    expect(deleteAccount).toHaveBeenCalledWith('m1')
  })

  it('busca as preferências de notificação do membro da sessão', async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useNotificationPreferences(), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(fetchNotificationPreferences).toHaveBeenCalledWith('m1')
    expect(result.current.data).toEqual(preferences)
  })

  it('não busca preferências quando não há sessão ativa', async () => {
    useAuthStore.getState().clear()
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useNotificationPreferences(), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.fetchStatus).toBe('idle'))
    expect(fetchNotificationPreferences).not.toHaveBeenCalled()
  })

  it('salva as preferências e atualiza o cache de notificações', async () => {
    const { queryClient, Wrapper } = createWrapper()
    const updated: NotificationPreferences = {
      pushEnabled: true,
      updatedAt: '2026-11-21T12:00:00.000Z',
    }
    setNotificationPreferences.mockResolvedValue(updated)

    const { result } = renderHook(() => useSetNotificationPreferences(), { wrapper: Wrapper })

    await act(async () => {
      await result.current.mutateAsync(true)
    })

    expect(setNotificationPreferences).toHaveBeenCalledWith('m1', true)
    expect(queryClient.getQueryData(profileKeys.notifications('m1'))).toEqual(updated)
  })

  it('busca o histórico de engajamento do membro da sessão', async () => {
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useEngagementHistory(), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(fetchEngagementHistory).toHaveBeenCalledWith('m1')
    expect(result.current.data).toEqual([])
  })

  it('não busca o histórico quando não há sessão ativa', async () => {
    useAuthStore.getState().clear()
    const { Wrapper } = createWrapper()
    const { result } = renderHook(() => useEngagementHistory(), { wrapper: Wrapper })

    await waitFor(() => expect(result.current.fetchStatus).toBe('idle'))
    expect(fetchEngagementHistory).not.toHaveBeenCalled()
  })
})
