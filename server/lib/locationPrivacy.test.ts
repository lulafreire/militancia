// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { Member, MemberRole } from '../../src/core/types/domain.js'
import { applyMapPrecision } from './locationPrivacy.js'

function member(overrides: Record<string, unknown> = {}): Member {
  return {
    id: 'm1',
    name: 'Ana Silva',
    email: 'ana@exemplo.com',
    role: 'militante' as MemberRole,
    city: 'São Paulo',
    state: 'SP',
    avatarUrl: undefined,
    lat: -23.5505,
    lng: -46.6333,
    mapPrecision: 'district',
    engagementPoints: 0,
    bio: undefined,
    joinedAt: '2026-01-01T00:00:00Z',
    onboardingCompleted: false,
    ...overrides,
  }
}

describe('camada de privacidade do mapa', () => {
  describe('applyMapPrecision', () => {
    it('exact devolve coordenadas reais sem ofuscar', () => {
      const result = applyMapPrecision(member({ mapPrecision: 'exact' }))
      expect(result.coordinatesObfuscated).toBe(false)
      expect(result.lat).toBe(-23.5505)
      expect(result.lng).toBe(-46.6333)
    })

    it('district ofusca e usa centroide da cidade', () => {
      const result = applyMapPrecision(member({ mapPrecision: 'district' }))
      expect(result.coordinatesObfuscated).toBe(true)
      // São Paulo: deslocamento mínimo de 0.25-0.5 km, então não deve ser o ponto exato
      expect(result.lat).not.toBe(-23.5505)
      expect(result.lng).not.toBe(-46.6333)
      // Deve estar perto da cidade (não no centro do Brasil)
      expect(result.lat).toBeGreaterThan(-24)
      expect(result.lat).toBeLessThan(-23)
    })

    it('approx ofusca com deslocamento pequeno ao redor do ponto real', () => {
      const result = applyMapPrecision(member({ mapPrecision: 'approx' }))
      expect(result.coordinatesObfuscated).toBe(true)
      // Deve estar perto do ponto real (deslocamento de 0.9-1.1 km)
      expect(Math.abs(result.lat - (-23.5505))).toBeLessThan(0.02) // ~2 km em graus
      expect(Math.abs(result.lng - (-46.6333))).toBeLessThan(0.02)
    })

    it('é determinístico: mesma pessoa mesmo ponto', () => {
      const m = member({ mapPrecision: 'district' })
      const r1 = applyMapPrecision(m)
      const r2 = applyMapPrecision(m)
      expect(r1.lat).toBe(r2.lat)
      expect(r1.lng).toBe(r2.lng)
    })

    it('pessoas diferentes têm pontos diferentes', () => {
      const r1 = applyMapPrecision(member({ id: 'm1', mapPrecision: 'district' }))
      const r2 = applyMapPrecision(member({ id: 'm2', mapPrecision: 'district' }))
      expect(
        r1.lat === r2.lat && r1.lng === r2.lng,
      ).toBe(false)
    })

    it('cidade desconhecida usa centroide do estado', () => {
      const result = applyMapPrecision(member({ mapPrecision: 'district', city: 'Cidade Inexistente', state: 'RJ' }))
      expect(result.coordinatesObfuscated).toBe(true)
      // Rio de Janeiro: lat ~-22.5
      expect(result.lat).toBeGreaterThan(-23)
      expect(result.lat).toBeLessThan(-22)
    })

    it('cidade e estado desconhecidos usam centro do Brasil', () => {
      const result = applyMapPrecision(
        member({ mapPrecision: 'district', city: 'X', state: 'XX' }),
      )
      expect(result.coordinatesObfuscated).toBe(true)
      expect(result.lat).toBeCloseTo(-14.235, 1)
      expect(result.lng).toBeCloseTo(-51.9253, 1)
    })
  })
})
