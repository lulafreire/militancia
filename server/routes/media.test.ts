// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getMediaHandler, uploadMediaHandler } from './media.js'
import { createAccessToken } from '../lib/auth.js'
import { query } from '../lib/db.js'
import { parseEnv } from '../lib/env.js'
import type { RouteContext } from '../lib/types.js'

const SESSION_SECRET = 'teste-de-sessao-com-mais-de-32-caracteres'

vi.mock('../lib/env.js', () => ({
  parseEnv: vi.fn(() => ({
    ok: true,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      DATABASE_URL: 'postgresql://u:p@host/db?sslmode=verify-full',
      RESEND_API_KEY: 're_test_1234567890abcdef',
      EMAIL_FROM: 'contato@lulafreire.com.br',
      SESSION_SECRET,
    },
  })),
  getEnv: vi.fn(() => ({
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    DATABASE_URL: 'postgresql://u:p@host/db?sslmode=verify-full',
    RESEND_API_KEY: 're_test_1234567890abcdef',
    EMAIL_FROM: 'contato@lulafreire.com.br',
    SESSION_SECRET,
  })),
}))

vi.mock('../lib/db.js', () => ({
  query: vi.fn(),
  getPool: vi.fn(() => ({ connect: vi.fn() })),
  withTransaction: vi.fn(),
}))

/** PNG 1×1 transparente (o mesmo fixture clássico de upload). */
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)
const PNG_DATA_URL = `data:image/png;base64,${PNG_BYTES.toString('base64')}`

function makeContext(
  overrides: {
    method?: string
    url?: string
    headers?: Record<string, string>
    body?: Record<string, unknown>
    params?: Record<string, string>
  } = {},
): RouteContext {
  const method = overrides.method ?? 'POST'
  const url = new URL(overrides.url ?? 'http://localhost/api/media')
  const headers = new Headers(overrides.headers ?? {})
  const request = new Request(url.toString(), { method, headers })
  return {
    request,
    url,
    path: url.pathname.replace(/^\/api/, ''),
    params: overrides.params ?? {},
    body: overrides.body,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /media (uploadMedia)', () => {
  it('exige token de acesso (401)', async () => {
    const response = await uploadMediaHandler(
      makeContext({ body: { fileName: 'f.png', contentType: 'image/png', data: PNG_DATA_URL } }),
    )
    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toMatchObject({ code: 'missing_access_token' })
  })

  it('rejeita corpo inválido (400)', async () => {
    const token = createAccessToken('m1')
    const response = await uploadMediaHandler(
      makeContext({
        headers: { authorization: `Bearer ${token}` },
        body: { contentType: 'image/png', data: PNG_DATA_URL },
      }),
    )
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({ code: 'validation_error' })
  })

  it('rejeita contentType que não é imagem com 415', async () => {
    const token = createAccessToken('m1')
    const response = await uploadMediaHandler(
      makeContext({
        headers: { authorization: `Bearer ${token}` },
        body: { fileName: 'doc.pdf', contentType: 'application/pdf', data: PNG_DATA_URL },
      }),
    )
    expect(response.status).toBe(415)
    await expect(response.json()).resolves.toMatchObject({ code: 'unsupported_media_type' })
  })

  it('rejeita base64 inválido ou vazio com 400', async () => {
    const token = createAccessToken('m1')
    for (const data of ['data:image/png;base64,###', 'data:image/png;base64,']) {
      const response = await uploadMediaHandler(
        makeContext({
          headers: { authorization: `Bearer ${token}` },
          body: { fileName: 'f.png', contentType: 'image/png', data },
        }),
      )
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({ code: 'validation_error' })
    }
  })

  it('rejeita arquivo acima de 5 MB decodificados com 413', async () => {
    const token = createAccessToken('m1')
    const grande = `data:image/png;base64,${'A'.repeat(7 * 1024 * 1024)}`
    const response = await uploadMediaHandler(
      makeContext({
        headers: { authorization: `Bearer ${token}` },
        body: { fileName: 'grande.png', contentType: 'image/png', data: grande },
      }),
    )
    expect(response.status).toBe(413)
    await expect(response.json()).resolves.toMatchObject({ code: 'payload_too_large' })
  })

  it('grava os bytes e devolve a URL pública (201)', async () => {
    const token = createAccessToken('m1')
    vi.mocked(query).mockResolvedValueOnce([{ id: 'abc123' }])

    const response = await uploadMediaHandler(
      makeContext({
        headers: { authorization: `Bearer ${token}` },
        body: { fileName: 'foto.png', contentType: 'image/png', data: PNG_DATA_URL },
      }),
    )

    expect(response.status).toBe(201)
    const payload = (await response.json()) as { url: string }
    expect(payload.url).toMatch(/^http:\/\/localhost\/api\/media\/[0-9a-f]{64}$/)

    const [sql, params] = vi.mocked(query).mock.calls[0]
    expect(sql).toContain('INSERT INTO media')
    expect(sql).toContain('WHERE EXISTS')
    expect(params?.[2]).toBe('foto.png')
    expect(params?.[3]).toBe('image/png')
    expect(params?.[5]).toBe(PNG_BYTES.length)
    expect(Buffer.from(params?.[6] as Uint8Array).equals(PNG_BYTES)).toBe(true)
  })

  it('responde 404 quando o token é de conta excluída', async () => {
    const token = createAccessToken('fantasma')
    vi.mocked(query).mockResolvedValueOnce([])

    const response = await uploadMediaHandler(
      makeContext({
        headers: { authorization: `Bearer ${token}` },
        body: { fileName: 'foto.png', contentType: 'image/png', data: PNG_DATA_URL },
      }),
    )
    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toMatchObject({ code: 'member_not_found' })
  })

  it('responde 503 sem banco configurado', async () => {
    vi.mocked(parseEnv).mockReturnValueOnce({ ok: false, issues: ['DATABASE_URL não configurada'] })
    const token = createAccessToken('m1')
    const response = await uploadMediaHandler(
      makeContext({
        headers: { authorization: `Bearer ${token}` },
        body: { fileName: 'f.png', contentType: 'image/png', data: PNG_DATA_URL },
      }),
    )
    expect(response.status).toBe(503)
  })
})

describe('GET /media/:mediaId (getMedia)', () => {
  it('serve os bytes com cache imutável e nosniff', async () => {
    vi.mocked(query).mockResolvedValueOnce([
      { id: 'abc123', content_type: 'image/png', data: PNG_BYTES },
    ])

    const response = await getMediaHandler(
      makeContext({
        method: 'GET',
        url: 'http://localhost/api/media/abc123',
        params: { mediaId: 'abc123' },
      }),
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    const body = Buffer.from(await response.arrayBuffer())
    expect(body.equals(PNG_BYTES)).toBe(true)
  })

  it('responde 404 para id inexistente', async () => {
    vi.mocked(query).mockResolvedValueOnce([])
    const response = await getMediaHandler(
      makeContext({
        method: 'GET',
        url: 'http://localhost/api/media/sumiu',
        params: { mediaId: 'sumiu' },
      }),
    )
    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toMatchObject({ code: 'media_not_found' })
  })

  it('responde 503 sem banco configurado', async () => {
    vi.mocked(parseEnv).mockReturnValueOnce({ ok: false, issues: ['DATABASE_URL não configurada'] })
    const response = await getMediaHandler(
      makeContext({ method: 'GET', url: 'http://localhost/api/media/abc', params: { mediaId: 'abc' } }),
    )
    expect(response.status).toBe(503)
  })
})
