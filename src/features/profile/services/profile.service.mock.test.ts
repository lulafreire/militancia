import { describe, expect, it } from 'vitest'
import { membersSeed } from '@/mocks/data/members'
import {
  changePassword,
  deleteAccount,
  exportPersonalData,
  fetchNotificationPreferences,
  setNotificationPreferences,
  updateAvatar,
} from './profile.service'

describe('profile.service — modo mock (complemento)', () => {
  // Cada teste usa um militante diferente para não interferir no estado do banco em memória.
  it('envia a foto do perfil e devolve o membro atualizado', async () => {
    const member = await updateAvatar('m2', 'data:image/png;base64,AAA')

    expect(member.id).toBe('m2')
    expect(member.avatarUrl).toContain('data:image/png')
  })

  it('remove a foto do perfil quando não há imagem', async () => {
    const withAvatar = await updateAvatar('m3', 'data:image/png;base64,BBB')
    expect(withAvatar.avatarUrl).toBeDefined()

    const withoutAvatar = await updateAvatar('m3')
    expect(withoutAvatar.avatarUrl).toBeUndefined()
  })

  it('falha ao enviar a foto de um militante inexistente', async () => {
    await expect(updateAvatar('inexistente', 'data:image/png;base64,AAA')).rejects.toBeTruthy()
  })

  it('troca a senha do militante', async () => {
    await expect(changePassword('m4', 'senha-atual', 'nova-senha-123')).resolves.toBeUndefined()
  })

  it('recusa senha atual vazia ou senha nova curta', async () => {
    await expect(changePassword('m5', '', 'nova-senha-123')).rejects.toBeTruthy()
    await expect(changePassword('m5', 'senha-atual', '123')).rejects.toBeTruthy()
  })

  it('exporta os dados pessoais do titular', async () => {
    const data = await exportPersonalData('m6')

    expect(data.member.id).toBe('m6')
    expect(data.member.name).toBe(membersSeed[5]?.name)
    expect(Array.isArray(data.posts)).toBe(true)
    expect(Array.isArray(data.engagement)).toBe(true)
  })

  it('falha ao exportar os dados de um militante inexistente', async () => {
    await expect(exportPersonalData('inexistente')).rejects.toBeTruthy()
  })

  it('consulta e salva as preferências de notificação', async () => {
    const initial = await fetchNotificationPreferences('m7')
    expect(initial.pushEnabled).toBe(false)

    const updated = await setNotificationPreferences('m7', true)
    expect(updated.pushEnabled).toBe(true)

    const stored = await fetchNotificationPreferences('m7')
    expect(stored.pushEnabled).toBe(true)
  })

  it('exclui a conta e os dados do titular', async () => {
    await expect(deleteAccount('m20')).resolves.toBeUndefined()
    await expect(exportPersonalData('m20')).rejects.toBeTruthy()
  })

  it('falha ao excluir uma conta inexistente', async () => {
    await expect(deleteAccount('inexistente')).rejects.toBeTruthy()
  })
})
