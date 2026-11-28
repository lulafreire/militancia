import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
}))

vi.mock('@/core/services/api.client', () => ({
  apiClient: { get: mocks.get },
}))

vi.mock('@/core/config/appConfig', () => ({
  appConfig: {
    useMocks: false,
    geocoding: {
      cacheTtlMs: 60_000,
      maxCachedQueries: 10,
      minRequestIntervalMs: 0,
    },
  },
}))

import {
  clearGeocodingCache,
  isGeocodingAbortError,
  searchAddress,
} from '@/core/services/geocoding.service'

describe('geocoding.service', () => {
  beforeEach(() => {
    clearGeocodingCache()
    mocks.get.mockReset()
  })

  it('normaliza a consulta e reutiliza o resultado em cache', async () => {
    mocks.get.mockResolvedValue({
      data: [{ label: 'Praça da Sé, São Paulo', lat: -23.55, lng: -46.63 }],
    })

    const first = await searchAddress('  São Paulo  ')
    const second = await searchAddress('são paulo')

    expect(first).toEqual(second)
    expect(mocks.get).toHaveBeenCalledTimes(1)
    expect(mocks.get).toHaveBeenCalledWith('/geocode/search', {
      params: { q: 'São Paulo', limit: 5 },
      signal: undefined,
    })
  })

  it('não consulta a API para textos curtos', async () => {
    await expect(searchAddress('SP')).resolves.toEqual([])
    expect(mocks.get).not.toHaveBeenCalled()
  })

  it('propaga o cancelamento da requisição', async () => {
    mocks.get.mockImplementation(
      (_path: string, config: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          config.signal?.addEventListener('abort', () => {
            reject(new DOMException('cancelado', 'AbortError'))
          })
        }),
    )

    const controller = new AbortController()
    const request = searchAddress('Brasília', { signal: controller.signal })
    const rejection = expect(request).rejects.toMatchObject({ name: 'AbortError' })
    await vi.waitFor(() => expect(mocks.get).toHaveBeenCalledTimes(1))
    controller.abort()

    await rejection
    expect(isGeocodingAbortError(await request.catch((error) => error))).toBe(true)
    expect(mocks.get.mock.calls[0][1].signal).toBe(controller.signal)
  })

  it('rejeita coordenadas inválidas retornadas pela API', async () => {
    mocks.get.mockResolvedValue({
      data: [{ label: 'Coordenada inválida', lat: 120, lng: -46.63 }],
    })

    await expect(searchAddress('Coordenada inválida')).rejects.toThrow()
  })
})
