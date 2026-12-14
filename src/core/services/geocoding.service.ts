import { appConfig } from '@/core/config/appConfig'
import { apiClient } from '@/core/services/api.client'
import { isAbortError } from '@/core/services/httpError'
import { geocodingResultListSchema, geocodeReverseSchema } from '@/core/schemas'
import type { GeocodingResult } from '@/core/types/domain'

export interface GeocodingSearchOptions {
  signal?: AbortSignal
  limit?: number
}

interface CacheEntry {
  expiresAt: number
  results: GeocodingResult[]
}

const searchCache = new Map<string, CacheEntry>()
let requestQueue: Promise<void> = Promise.resolve()
let lastRequestStartedAt = 0

function createAbortError(): DOMException {
  return new DOMException('A busca de endereço foi cancelada.', 'AbortError')
}

function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve()
  if (signal?.aborted) return Promise.reject(createAbortError())

  return new Promise((resolve, reject) => {
    let timeout = 0
    const handleAbort = () => {
      window.clearTimeout(timeout)
      reject(createAbortError())
    }
    timeout = window.setTimeout(() => {
      signal?.removeEventListener('abort', handleAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', handleAbort, { once: true })
  })
}

function enqueueRequest<T>(operation: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const result = requestQueue.then(async () => {
    const elapsed = Date.now() - lastRequestStartedAt
    const wait = Math.max(0, appConfig.geocoding.minRequestIntervalMs - elapsed)
    await abortableDelay(wait, signal)
    if (signal?.aborted) throw createAbortError()
    lastRequestStartedAt = Date.now()
    return operation()
  })

  requestQueue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

function cacheKey(query: string, limit: number): string {
  return `${query.trim().toLocaleLowerCase('pt-BR')}|${limit}`
}

function readCache(key: string): GeocodingResult[] | undefined {
  const entry = searchCache.get(key)
  if (!entry) return undefined
  if (entry.expiresAt <= Date.now()) {
    searchCache.delete(key)
    return undefined
  }
  return entry.results.map((result) => ({ ...result }))
}

function writeCache(key: string, results: GeocodingResult[]): void {
  if (searchCache.size >= appConfig.geocoding.maxCachedQueries) {
    const oldestKey = searchCache.keys().next().value as string | undefined
    if (oldestKey) searchCache.delete(oldestKey)
  }
  searchCache.set(key, {
    expiresAt: Date.now() + appConfig.geocoding.cacheTtlMs,
    results: results.map((result) => ({ ...result })),
  })
}

/** Limpa o cache em memória; usado em testes e ao trocar a sessão. */
export function clearGeocodingCache(): void {
  searchCache.clear()
}

export function isGeocodingAbortError(error: unknown): boolean {
  return isAbortError(error)
}

/**
 * Busca de endereços pelo proxy da API. O browser não chama o Nominatim diretamente:
 * o backend deve aplicar o provedor, o cache compartilhado, o rate limit e a política de uso.
 */
export async function searchAddress(
  query: string,
  options: GeocodingSearchOptions = {},
): Promise<GeocodingResult[]> {
  const trimmed = query.trim()
  const limit = Math.min(Math.max(options.limit ?? 5, 1), 10)
  if (trimmed.length < 3) return []
  if (options.signal?.aborted) throw createAbortError()

  const key = cacheKey(trimmed, limit)
  const cached = readCache(key)
  if (cached) return cached

  if (appConfig.useMocks) {
    await abortableDelay(120, options.signal)
    const normalized = trimmed.toLocaleLowerCase('pt-BR')
    const results = MOCK_PLACES.filter(
      (place) =>
        place.label.toLocaleLowerCase('pt-BR').includes(normalized) ||
        place.city.toLocaleLowerCase('pt-BR').includes(normalized),
    )
      .slice(0, limit)
      .map(({ city: _city, ...result }) => result)
    writeCache(key, results)
    return results
  }

  const response = await enqueueRequest(
    () =>
      apiClient.get('/geocode/search', {
        params: { q: trimmed, limit },
        signal: options.signal,
      }),
    options.signal,
  )
  const results = geocodingResultListSchema.parse(response.data)
  writeCache(key, results)
  return results
}

/**
 * E6 — geocodificação reversa pelo proxy da API: resolve o endereço textual a
 * partir das coordenadas do GPS (usado no onboarding para preencher o campo de
 * endereço automaticamente).
 */
export async function reverseGeocode(
  lat: number,
  lng: number,
  options: GeocodingSearchOptions = {},
): Promise<string> {
  if (options.signal?.aborted) throw createAbortError()

  if (appConfig.useMocks) {
    await abortableDelay(120, options.signal)
    return MOCK_PLACES[0]?.label ?? 'Endereço de demonstração'
  }

  const response = await enqueueRequest(
    () =>
      apiClient.get('/geocode/reverse', {
        params: { lat, lng },
        signal: options.signal,
      }),
    options.signal,
  )
  return geocodeReverseSchema.parse(response.data).label
}

interface MockPlace extends GeocodingResult {
  city: string
}

const MOCK_PLACES: MockPlace[] = [
  {
    label: 'Praça da Sé, Sé, São Paulo - SP',
    city: 'São Paulo',
    lat: -23.5505,
    lng: -46.6333,
  },
  {
    label: 'Avenida Paulista, Bela Vista, São Paulo - SP',
    city: 'São Paulo',
    lat: -23.5613,
    lng: -46.6559,
  },
  {
    label: 'Cinelandia, Centro, Rio de Janeiro - RJ',
    city: 'Rio de Janeiro',
    lat: -22.911,
    lng: -43.1769,
  },
  {
    label: 'Praça da Liberdade, Savassi, Belo Horizonte - MG',
    city: 'Belo Horizonte',
    lat: -19.9319,
    lng: -43.9385,
  },
  {
    label: 'Pelourinho, Centro Histórico, Salvador - BA',
    city: 'Salvador',
    lat: -12.9718,
    lng: -38.5011,
  },
  {
    label: 'Marco Zero, Recife Antigo, Recife - PE',
    city: 'Recife',
    lat: -8.0631,
    lng: -34.8711,
  },
  {
    label: 'Praça do Ferreira, Centro, Fortaleza - CE',
    city: 'Fortaleza',
    lat: -3.7275,
    lng: -38.5011,
  },
  {
    label: 'Praça Tiradentes, Centro, Curitiba - PR',
    city: 'Curitiba',
    lat: -25.4296,
    lng: -49.2719,
  },
  {
    label: 'Praça da Matriz, Centro Histórico, Porto Alegre - RS',
    city: 'Porto Alegre',
    lat: -30.0346,
    lng: -51.2177,
  },
  {
    label: 'Esplanada dos Ministérios, Brasília - DF',
    city: 'Brasília',
    lat: -15.7998,
    lng: -47.8645,
  },
]
