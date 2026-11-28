import { describe, expect, it } from 'vitest'
import { updateProfile } from './profile.service'

describe('profile.service — modo mock', () => {
  it('atualiza os dados públicos do perfil', async () => {
    const member = await updateProfile('m1', {
      name: 'Ana Souza Atualizada',
      avatarUrl: 'https://example.org/ana.png',
      bio: 'Bio atualizada pelo teste de serviço.',
      city: 'Campinas',
      state: 'SP',
      addressLabel: 'Campinas, SP',
      lat: -22.9058,
      lng: -47.0608,
      mapPrecision: 'approx',
    })

    expect(member.id).toBe('m1')
    expect(member.name).toBe('Ana Souza Atualizada')
    expect(member.city).toBe('Campinas')
    expect(member.mapPrecision).toBe('approx')
  })
})
