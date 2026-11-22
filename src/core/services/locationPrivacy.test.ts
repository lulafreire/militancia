import { describe, expect, it } from 'vitest'
import { applyMapPrecision } from '@/core/services/locationPrivacy'
import { membersSeed } from '@/mocks/data/members'

describe('applyMapPrecision (LGPD)', () => {
  it('mantém a coordenada exata quando escolhido', () => {
    const member = membersSeed.find((item) => item.mapPrecision === 'exact')
    expect(member).toBeDefined()
    const result = applyMapPrecision(member!)
    expect(result.lat).toBe(member!.lat)
    expect(result.lng).toBe(member!.lng)
    expect(result.coordinatesObfuscated).toBe(false)
  })

  it('usa o centroide da cidade para a precisão de bairro', () => {
    const member = membersSeed.find((item) => item.mapPrecision === 'district')
    const result = applyMapPrecision(member!)
    expect(result.coordinatesObfuscated).toBe(true)
    expect(result.lat).toBeCloseTo(-23.5505, 1) // São Paulo (primeiro membro com "district")
  })

  it('aplica deslocamento determinístico para localização aproximada', () => {
    const member = membersSeed.find((item) => item.mapPrecision === 'approx')!
    const first = applyMapPrecision(member)
    const second = applyMapPrecision(member)
    expect(first.lat).toBe(second.lat)
    expect(first.lng).toBe(second.lng)
    expect(first.coordinatesObfuscated).toBe(true)
    expect(Math.abs(first.lat - member.lat)).toBeLessThanOrEqual(0.02)
  })

  it('marca como protegida toda localização não exata', () => {
    for (const member of membersSeed.filter((item) => item.mapPrecision !== 'exact')) {
      expect(applyMapPrecision(member).coordinatesObfuscated, member.id).toBe(true)
    }
  })
})
