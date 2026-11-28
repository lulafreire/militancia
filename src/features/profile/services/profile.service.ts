import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { uploadImage } from '@/core/services/mediaStorage.service'
import { memberSchema, notificationPreferencesSchema } from '@/core/schemas'
import type {
  Member,
  NotificationPreferences,
  OnboardingInput,
  PersonalDataExport,
} from '@/core/types/domain'
import { loadMockDb } from '@/mocks/loadMockDb'

export async function updateProfile(memberId: string, input: OnboardingInput): Promise<Member> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(240)
    return mockDb.updateProfile(memberId, input)
  }
  const { data } = await apiClient.put('/members/me', input)
  return memberSchema.parse(data)
}

/** Envia (ou remove) a foto do perfil. */
export async function updateAvatar(
  memberId: string,
  dataUrl?: string,
): Promise<Member> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(240)
    const avatarUrl = dataUrl ? await uploadImage(dataUrl, 'avatar.jpg') : undefined
    return mockDb.updateAvatar(memberId, avatarUrl)
  }
  if (!dataUrl) {
    const { data } = await apiClient.delete('/members/me/avatar')
    return memberSchema.parse(data)
  }
  const { data } = await apiClient.post('/members/me/avatar', {
    fileName: 'avatar.jpg',
    contentType: dataUrl.slice(5, dataUrl.indexOf(';')),
    data: dataUrl,
  })
  return memberSchema.parse(data)
}

/** Troca de senha do usuário logado. */
export async function changePassword(
  memberId: string,
  currentPassword: string,
  password: string,
): Promise<void> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(240)
    mockDb.changePassword(memberId, currentPassword, password)
    return
  }
  await apiClient.post('/members/me/password', { currentPassword, password })
}

/** Exportação dos próprios dados (portabilidade LGPD). */
export async function exportPersonalData(memberId: string): Promise<PersonalDataExport> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(280)
    return mockDb.exportPersonalData(memberId)
  }
  const { data } = await apiClient.get('/members/me/export')
  return data as PersonalDataExport
}

/** Exclusão da conta e dos dados pessoais. */
export async function deleteAccount(memberId: string): Promise<void> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(280)
    mockDb.deleteAccount(memberId)
    return
  }
  await apiClient.delete('/members/me')
}

/** Preferências de notificação push (ativar/desativar). */
export async function fetchNotificationPreferences(
  memberId: string,
): Promise<NotificationPreferences> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(100)
    return mockDb.getNotificationPreferences(memberId)
  }
  const { data } = await apiClient.get('/members/me/notification-preferences')
  return notificationPreferencesSchema.parse(data)
}

export async function setNotificationPreferences(
  memberId: string,
  pushEnabled: boolean,
): Promise<NotificationPreferences> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(120)
    return mockDb.setNotificationPreferences(memberId, pushEnabled)
  }
  const { data } = await apiClient.put('/members/me/notification-preferences', { pushEnabled })
  return notificationPreferencesSchema.parse(data)
}
