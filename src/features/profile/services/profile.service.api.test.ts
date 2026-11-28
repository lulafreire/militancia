import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('@/core/services/api.client', () => ({
  apiClient: api,
  delay: vi.fn(async () => undefined),
}))

vi.mock('@/core/config/appConfig', () => ({
  appConfig: {
    useMocks: false,
  },
}))

import type { Member, NotificationPreferences, PersonalDataExport } from '@/core/types/domain'
import {
  changePassword,
  deleteAccount,
  exportPersonalData,
  fetchNotificationPreferences,
  setNotificationPreferences,
  updateAvatar,
  updateProfile,
} from './profile.service'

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
  bio: 'Coordenação estadual.',
  joinedAt: '2023-02-11T12:00:00.000Z',
  onboardingCompleted: true,
}

const preferences: NotificationPreferences = {
  pushEnabled: true,
  updatedAt: '2026-11-20T12:00:00.000Z',
}

describe('profile.service — caminho da API real', () => {
  beforeEach(() => {
    api.get.mockReset()
    api.post.mockReset()
    api.put.mockReset()
    api.delete.mockReset()
  })

  it('atualiza o perfil em /members/me e devolve o membro validado', async () => {
    api.put.mockResolvedValue({ data: member })

    const result = await updateProfile('m1', {
      name: 'Ana Souza',
      bio: 'Bio atualizada.',
      city: 'Campinas',
      state: 'SP',
      lat: -22.9058,
      lng: -47.0608,
      mapPrecision: 'approx',
    })

    expect(api.put).toHaveBeenCalledWith('/members/me', {
      name: 'Ana Souza',
      bio: 'Bio atualizada.',
      city: 'Campinas',
      state: 'SP',
      lat: -22.9058,
      lng: -47.0608,
      mapPrecision: 'approx',
    })
    expect(result).toEqual(member)
  })

  it('rejeita payloads de membro inválidos retornados pela API', async () => {
    api.put.mockResolvedValue({ data: { id: 'm1', name: 'A' } })

    await expect(
      updateProfile('m1', {
        name: 'Ana Souza',
        city: 'Campinas',
        state: 'SP',
        lat: -22.9058,
        lng: -47.0608,
        mapPrecision: 'approx',
      }),
    ).rejects.toBeTruthy()
  })

  it('envia a foto do perfil para /members/me/avatar', async () => {
    api.post.mockResolvedValue({ data: member })

    await updateAvatar('m1', 'data:image/png;base64,AAA')

    expect(api.post).toHaveBeenCalledWith('/members/me/avatar', {
      fileName: 'avatar.jpg',
      contentType: 'image/png',
      data: 'data:image/png;base64,AAA',
    })
    expect(api.delete).not.toHaveBeenCalled()
  })

  it('remove a foto do perfil quando não há imagem', async () => {
    api.delete.mockResolvedValue({ data: { ...member, avatarUrl: undefined } })

    const result = await updateAvatar('m1')

    expect(api.delete).toHaveBeenCalledWith('/members/me/avatar')
    expect(api.post).not.toHaveBeenCalled()
    expect(result.avatarUrl).toBeUndefined()
  })

  it('troca a senha pela rota autenticada', async () => {
    api.post.mockResolvedValue({ data: undefined })

    await changePassword('m1', 'senha-atual', 'nova-senha-123')

    expect(api.post).toHaveBeenCalledWith('/members/me/password', {
      currentPassword: 'senha-atual',
      password: 'nova-senha-123',
    })
  })

  it('exporta os dados pessoais do titular', async () => {
    const payload: PersonalDataExport = {
      generatedAt: '2026-11-20T12:00:00.000Z',
      member,
      posts: [],
      events: [],
      rsvps: [],
      engagement: [],
    }
    api.get.mockResolvedValue({ data: payload })

    const result = await exportPersonalData('m1')

    expect(api.get).toHaveBeenCalledWith('/members/me/export')
    expect(result).toEqual(payload)
  })

  it('exclui a conta autenticada', async () => {
    api.delete.mockResolvedValue({ data: undefined })

    await deleteAccount('m1')

    expect(api.delete).toHaveBeenCalledWith('/members/me')
  })

  it('busca as preferências de notificação validadas', async () => {
    api.get.mockResolvedValue({ data: preferences })

    const result = await fetchNotificationPreferences('m1')

    expect(api.get).toHaveBeenCalledWith('/members/me/notification-preferences')
    expect(result).toEqual(preferences)
  })

  it('rejeita preferências de notificação inválidas', async () => {
    api.get.mockResolvedValue({ data: { pushEnabled: 'sim' } })

    await expect(fetchNotificationPreferences('m1')).rejects.toBeTruthy()
  })

  it('salva as preferências de notificação', async () => {
    api.put.mockResolvedValue({ data: preferences })

    const result = await setNotificationPreferences('m1', true)

    expect(api.put).toHaveBeenCalledWith('/members/me/notification-preferences', {
      pushEnabled: true,
    })
    expect(result).toEqual(preferences)
  })
})
