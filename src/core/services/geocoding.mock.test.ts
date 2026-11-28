import { beforeEach, describe, expect, it } from 'vitest'
import { clearGeocodingCache, searchAddress } from './geocoding.service'

describe('geocoding.service — mocks locais', () => {
  beforeEach(() => clearGeocodingCache())

  it('normaliza e limita os resultados locais', async () => {
    const results = await searchAddress('  são paulo  ', { limit: 1 })

    expect(results).toHaveLength(1)
    expect(results[0].label).toContain('São Paulo')
  })

  it('reutiliza resultados em cache', async () => {
    const first = await searchAddress('Brasília')
    const second = await searchAddress('brasília')

    expect(second).toEqual(first)
  })

  it('não busca textos curtos', async () => {
    await expect(searchAddress('SP')).resolves.toEqual([])
  })
})
