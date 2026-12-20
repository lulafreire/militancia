// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetGeocodeRateLimit, reverseGeocodeHandler, searchGeocodeHandler } from './geocode.js'
import { createAccessToken } from '../lib/auth.js'
import { query } from '../lib/db.js'
import type { RouteContext } from '../lib/types.js'

const SESSION_SECRET = 'teste-de-sessao-com-mais-de-32-caracteres'

const ENV = {
  NODE_ENV: 'test' as const,
  LOG_LEVEL: 'error' as const,
  DATABASE_URL: 'postgresql://u:p@host/db?sslmode=verify-full',
  RESEND_API_KEY: 're_test_1234567890abcdef',
  EMAIL_FROM: 'contato@lulafreire.com.br',
  SESSION_SECRET,
  GEOCODE_PROVIDER_URL: 'https://nominatim.exemplo/search',
}

vi.mock('../lib/env.js', () => ({
  parseEnv: vi.fn(() => ({ ok: true, env: ENV })),
  getEnv: vi.fn(() => ENV),
}))

vi.mock('../lib/db.js', () => ({
  query: vi.fn(),
  getPool: vi.fn(() => ({ connect: vi.fn() })),
  withTransaction: vi.fn(),
}))

const RESULTADOS = [
  { label: 'Praça da Sé, São Paulo - SP', lat: -23.5505, lng: -46.6333 },
  { label: 'Avenida Paulista, São Paulo - SP', lat: -23.5613, lng: -46.6559 },
]

function makeContext(
  overrides: { url?: string; headers?: Record<string, string> } = {},
): RouteContext {
  const url = new URL(
    overrides.url ?? 'http://localhost/api/geocode/search?q=praca%20da%20se&limit=5',
  )
  const headers = new Headers(overrides.headers ?? {})
  const request = new Request(url.toString(), { method: 'GET', headers })
  return { request, url, path: url.pathname.replace(/^\/api/, ''), params: {}, body: undefined }
}

const authorization = () => ({ authorization: `Bearer ${createAccessToken('m1')}` })

beforeEach(() => {
  vi.resetAllMocks()
  resetGeocodeRateLimit()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('GET /geocode/search (searchGeocode)', () => {
  it('exige token de acesso (401)', async () => {
    const response = await searchGeocodeHandler(makeContext())
    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toMatchObject({ code: 'missing_access_token' })
  })

  it('rejeita consulta curta (400)', async () => {
    const response = await searchGeocodeHandler(
      makeContext({ url: 'http://localhost/api/geocode/search?q=ab', headers: authorization() }),
    )
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({ code: 'validation_error' })
  })

  it('rejeita limit fora de 1..10 (400)', async () => {
    for (const limit of ['0', '11', '3.5', 'abc']) {
      const response = await searchGeocodeHandler(
        makeContext({
          url: `http://localhost/api/geocode/search?q=praca&limit=${encodeURIComponent(limit)}`,
          headers: authorization(),
        }),
      )
      expect(response.status).toBe(400)
    }
  })

  it('rejeita viés de localização inválido (400)', async () => {
    for (const coords of ['lat=95&lng=0', 'lat=0&lng=-200', 'lat=abc&lng=0', 'lat=-23&lng=']) {
      const response = await searchGeocodeHandler(
        makeContext({
          url: `http://localhost/api/geocode/search?q=praca&${coords}`,
          headers: authorization(),
        }),
      )
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({ code: 'validation_error' })
    }
  })

  it('cache hit devolve os resultados sem chamar o provedor', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    vi.mocked(query).mockResolvedValueOnce([{ results: RESULTADOS }])

    const response = await searchGeocodeHandler(makeContext({ headers: authorization() }))

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual(RESULTADOS)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('cache miss chama o provedor (User-Agent, pt-BR, Brasil, pacing) e grava o cache', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          display_name: 'Praça da Sé, São Paulo - SP',
          lat: '-23.5505',
          lon: '-46.6333',
          address: {
            road: 'Praça da Sé',
            city: 'São Paulo',
            suburb: 'Sé',
            'ISO3166-2-lvl4': 'BR-SP',
          },
        },
        { display_name: 'Inválido', lat: 'x', lon: '-46' },
      ],
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.mocked(query).mockResolvedValue([]) // leitura do cache vazia + gravações

    const response = await searchGeocodeHandler(
      makeContext({
        url: 'http://localhost/api/geocode/search?q=praca%20da%20se&limit=5',
        headers: authorization(),
      }),
    )

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual([
      {
        label: 'Praça da Sé, São Paulo - SP',
        lat: -23.5505,
        lng: -46.6333,
        district: 'Sé',
        city: 'São Paulo',
        state: 'SP',
      },
    ]) // item inválido filtrado

    const [urlChamada, init] = fetchMock.mock.calls[0]
    expect(String(urlChamada)).toContain('https://nominatim.exemplo/search')
    expect(String(urlChamada)).toContain('q=praca+da+se')
    expect(String(urlChamada)).toContain('format=jsonv2')
    expect(String(urlChamada)).toContain('accept-language=pt-BR')
    expect(String(urlChamada)).toContain('countrycodes=br')
    expect(String(urlChamada)).toContain('addressdetails=1')
    expect(String(urlChamada)).not.toContain('viewbox=')
    expect((init as { headers: Record<string, string> }).headers['User-Agent']).toContain(
      'MilitanciaConectada',
    )

    const sqls = vi.mocked(query).mock.calls.map(([sql]) => sql as string)
    expect(sqls.some((sql) => sql.includes('INSERT INTO geocode_cache'))).toBe(true)
    expect(
      sqls.some((sql) => sql.includes('DELETE FROM geocode_cache WHERE expires_at < now()')),
    ).toBe(true)
  })

  it('usa viés de localização: busca limitada à região primeiro e devolve o resultado local', async () => {
    const local = [
      {
        display_name: 'Rua Silva Jardim, Centro, Irecê - BA',
        lat: '-11.3009',
        lon: '-41.8558',
        address: { village: 'Irecê', municipality: 'Irecê', 'ISO3166-2-lvl4': 'BR-BA' },
      },
    ]
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => local })
    vi.stubGlobal('fetch', fetchMock)
    vi.mocked(query).mockResolvedValue([])

    const response = await searchGeocodeHandler(
      makeContext({
        url: 'http://localhost/api/geocode/search?q=rua%20silva%20jardim&lat=-11.30&lng=-41.8558',
        headers: authorization(),
      }),
    )

    expect(response.status).toBe(200)
    const [urlChamada] = fetchMock.mock.calls[0]
    const chamada = String(urlChamada)
    expect(chamada).toContain('viewbox=')
    expect(chamada).toContain('bounded=1')
    expect(chamada).toContain('countrycodes=br')
    expect(fetchMock).toHaveBeenCalledTimes(1) // a caixa local já bastou
  })

  it('refaz a busca em todo o país quando a caixa local não encontra nada', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => [] }) // caixa local vazia
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            display_name: 'Rua Silva Jardim, Centro, Irecê - BA',
            lat: '-11.3009',
            lon: '-41.8558',
          },
        ],
      })
    vi.stubGlobal('fetch', fetchMock)
    vi.mocked(query).mockResolvedValue([])

    const response = await searchGeocodeHandler(
      makeContext({
        url: 'http://localhost/api/geocode/search?q=rua%20silva%20jardim&lat=-11.30&lng=-41.8558',
        headers: authorization(),
      }),
    )

    expect(response.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [, segunda] = fetchMock.mock.calls
    expect(String(segunda[0])).not.toContain('bounded=1')
  })

  it('falha do provedor responde 503 sem quebrar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('provedor fora do ar')))
    vi.mocked(query).mockResolvedValue([]) // cache vazio

    const response = await searchGeocodeHandler(makeContext({ headers: authorization() }))

    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toMatchObject({ code: 'geocoding_unavailable' })
  })

  it('aplica rate limit por membro (429 na 31ª requisição da janela)', async () => {
    vi.mocked(query).mockResolvedValue([{ results: RESULTADOS }]) // cache hit sempre

    for (let i = 0; i < 30; i++) {
      const response = await searchGeocodeHandler(makeContext({ headers: authorization() }))
      expect(response.status).toBe(200)
    }

    const trigésimaPrimeira = await searchGeocodeHandler(makeContext({ headers: authorization() }))
    expect(trigésimaPrimeira.status).toBe(429)
    await expect(trigésimaPrimeira.json()).resolves.toMatchObject({ code: 'rate_limited' })
  })
})

describe('GET /geocode/reverse (reverseGeocode) — E6', () => {
  it('exige token de acesso (401)', async () => {
    const response = await reverseGeocodeHandler(
      makeContext({ url: 'http://localhost/api/geocode/reverse?lat=-23.55&lng=-46.63' }),
    )
    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toMatchObject({ code: 'missing_access_token' })
  })

  it('rejeita coordenadas inválidas (400)', async () => {
    for (const query of ['lat=95&lng=0', 'lat=0&lng=-200', 'lat=abc&lng=0']) {
      const response = await reverseGeocodeHandler(
        makeContext({
          url: `http://localhost/api/geocode/reverse?${query}`,
          headers: authorization(),
        }),
      )
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({ code: 'validation_error' })
    }
  })

  it('cache hit devolve o label sem chamar o provedor', async () => {
    vi.stubGlobal('fetch', vi.fn())
    vi.mocked(query).mockResolvedValueOnce([{ label: 'Praça da Sé, São Paulo - SP' }])

    const response = await reverseGeocodeHandler(
      makeContext({
        url: 'http://localhost/api/geocode/reverse?lat=-23.55&lng=-46.63',
        headers: authorization(),
      }),
    )

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ label: 'Praça da Sé, São Paulo - SP' })
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('cache miss consulta o provedor reverso e grava o cache', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ display_name: 'Praça da Sé, São Paulo - SP' }),
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.mocked(query).mockResolvedValue([]) // cache vazio + gravações

    const response = await reverseGeocodeHandler(
      makeContext({
        url: 'http://localhost/api/geocode/reverse?lat=-23.55&lng=-46.63',
        headers: authorization(),
      }),
    )

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ label: 'Praça da Sé, São Paulo - SP' })

    const [urlChamada, init] = fetchMock.mock.calls[0]
    expect(String(urlChamada)).toContain('/reverse')
    expect(String(urlChamada)).toContain('lat=-23.55')
    expect(String(urlChamada)).toContain('lon=-46.63')
    expect((init as { headers: Record<string, string> }).headers['User-Agent']).toContain(
      'MilitanciaConectada',
    )

    const sqls = vi.mocked(query).mock.calls.map(([sql]) => sql as string)
    expect(sqls.some((sql) => sql.includes("jsonb_build_object('label'"))).toBe(true)
  })

  it('falha do provedor responde 503 sem quebrar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('provedor fora do ar')))
    vi.mocked(query).mockResolvedValue([]) // cache vazio

    const response = await reverseGeocodeHandler(
      makeContext({
        url: 'http://localhost/api/geocode/reverse?lat=-23.55&lng=-46.63',
        headers: authorization(),
      }),
    )

    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toMatchObject({ code: 'geocoding_unavailable' })
  })
})
