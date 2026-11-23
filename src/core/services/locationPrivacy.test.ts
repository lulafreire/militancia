import { describe, expect, it } from 'vitest'
import type { Member } from '@/core/types/domain'
import { applyMapPrecision } from '@/core/services/locationPrivacy'
import { membersSeed } from '@/mocks/data/members'

const CITY_CENTROID_SAO_PAULO = { lat: -23.5505, lng: -46.6333 }
const STATE_CENTROID_SP = { lat: -22.5, lng: -48.5 }
const BRAZIL_CENTROID = { lat: -14.235, lng: -51.9253 }

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = toRadians(b.lat - a.lat)
  const dLng = toRadians(b.lng - a.lng)
  const haversine =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(haversine))
}

function buildMember(overrides: Partial<Member>): Member {
  return { ...membersSeed[0], ...overrides }
}

describe('applyMapPrecision (LGPD)', () => {
  it('mantém a coordenada exata quando escolhido', () => {
    const member = membersSeed.find((item) => item.mapPrecision === 'exact')
    expect(member).toBeDefined()
    const result = applyMapPrecision(member!)
    expect(result.lat).toBe(member!.lat)
    expect(result.lng).toBe(member!.lng)
    expect(result.coordinatesObfuscated).toBe(false)
  })

  it('mantém a coordenada da cidade para a precisão de bairro, sem expor o ponto exato', () => {
    const member = membersSeed.find((item) => item.mapPrecision === 'district')!
    const first = applyMapPrecision(member)
    const second = applyMapPrecision(member)

    expect(first.coordinatesObfuscated).toBe(true)
    expect(first.lat).not.toBe(member.lat)
    expect(first.lng).not.toBe(member.lng)
    expect(first.lat).toBe(second.lat)
    expect(first.lng).toBe(second.lng)
    // Continua dentro da área da cidade (São Paulo).
    expect(distanceKm(first, CITY_CENTROID_SAO_PAULO)).toBeLessThan(1)
  })

  it('aplica deslocamento determinístico de ~1 km ao redor do ponto real', () => {
    const member = membersSeed.find((item) => item.mapPrecision === 'approx')!
    const first = applyMapPrecision(member)
    const second = applyMapPrecision(member)

    expect(first.lat).toBe(second.lat)
    expect(first.lng).toBe(second.lng)
    expect(first.coordinatesObfuscated).toBe(true)
    expect(first.lat).not.toBe(member.lat)
    expect(first.lng).not.toBe(member.lng)

    const distance = distanceKm(member, first)
    expect(distance).toBeGreaterThanOrEqual(0.85)
    expect(distance).toBeLessThanOrEqual(1.15)
  })

  it('usa o centroide do estado quando a cidade é desconhecida', () => {
    const member = buildMember({
      id: 'test-unknown-city-sp',
      city: 'Cidade Inexistente',
      state: 'SP',
      mapPrecision: 'district',
    })
    const result = applyMapPrecision(member)

    expect(result.coordinatesObfuscated).toBe(true)
    expect(result.lat).not.toBe(member.lat)
    expect(result.lng).not.toBe(member.lng)
    expect(distanceKm(result, STATE_CENTROID_SP)).toBeLessThan(1)
  })

  it('usa o centroide do país quando cidade e estado são desconhecidos', () => {
    const member = buildMember({
      id: 'test-unknown-city-state',
      city: 'Cidade Inexistente',
      state: 'XX',
      mapPrecision: 'district',
    })
    const result = applyMapPrecision(member)

    expect(result.coordinatesObfuscated).toBe(true)
    expect(result.lat).not.toBe(member.lat)
    expect(result.lng).not.toBe(member.lng)
    expect(distanceKm(result, BRAZIL_CENTROID)).toBeLessThan(1)
  })

  it('mantém o "approx" ao redor do ponto real mesmo com cidade desconhecida', () => {
    const member = buildMember({
      id: 'test-unknown-city-approx',
      city: 'Cidade Inexistente',
      mapPrecision: 'approx',
    })
    const result = applyMapPrecision(member)

    expect(result.coordinatesObfuscated).toBe(true)
    expect(result.lat).not.toBe(member.lat)
    expect(result.lng).not.toBe(member.lng)
    expect(distanceKm(member, result)).toBeLessThanOrEqual(1.2)
  })

  it('marca como protegida toda localização não exata', () => {
    for (const member of membersSeed.filter((item) => item.mapPrecision !== 'exact')) {
      const result = applyMapPrecision(member)
      expect(result.coordinatesObfuscated, member.id).toBe(true)
      expect(result.lat !== member.lat || result.lng !== member.lng, member.id).toBe(true)
    }
  })
})
