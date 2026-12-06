// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { subscribePushHandler, unsubscribePushHandler } from './push.js'
import { createAccessToken } from '../lib/auth.js'
import { query } from '../lib/db.js'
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

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/exemplo'
const KEYS = { p256dh: 'chave-p256dh', auth: 'chave-auth' }

function makeContext(
  overrides: {
    method?: string
    headers?: Record<string, string>
    body?: Record<string, unknown>
  } = {},
): RouteContext {
  const method = overrides.method ?? 'POST'
  const url = new URL('http://localhost/api/push/subscriptions')
  const headers = new Headers({ 'user-agent': 'vitest', ...(overrides.headers ?? {}) })
  const request = new Request(url.toString(), { method, headers, body: undefined })
  return {
    request,
    url,
    path: url.pathname.replace(/^\/api/, ''),
    params: {},
    body: overrides.body,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /push/subscriptions (subscribePush)', () => {
  it('exige token de acesso (401)', async () => {
    const response = await subscribePushHandler(
      makeContext({ body: { endpoint: ENDPOINT, keys: KEYS } }),
    )
    expect(response.status).toBe(401)
    await expect(response.json()).resolves.toMatchObject({ code: 'missing_access_token' })
  })

  it('rejeita endpoint ausente ou fora de https (400)', async () => {
    const authorization = { authorization: `Bearer ${createAccessToken('m1')}` }
    for (const endpoint of [undefined, 'http://inseguro.example/fcm', '']) {
      const response = await subscribePushHandler(
        makeContext({ headers: authorization, body: { endpoint } }),
      )
      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toMatchObject({ code: 'validation_error' })
    }
  })

  it('rejeita chaves com tipo errado (400)', async () => {
    const response = await subscribePushHandler(
      makeContext({
        headers: { authorization: `Bearer ${createAccessToken('m1')}` },
        body: { endpoint: ENDPOINT, keys: { p256dh: 42, auth: 'ok' } },
      }),
    )
    expect(response.status).toBe(400)
  })

  it('registra a assinatura com upsert por endpoint (201)', async () => {
    vi.mocked(query).mockResolvedValueOnce([])

    const response = await subscribePushHandler(
      makeContext({
        headers: { authorization: `Bearer ${createAccessToken('m1')}` },
        body: { endpoint: ENDPOINT, keys: KEYS },
      }),
    )

    expect(response.status).toBe(201)

    const [sql, params] = vi.mocked(query).mock.calls[0]
    expect(sql).toContain('INSERT INTO push_subscriptions')
    expect(sql).toContain('ON CONFLICT (endpoint) DO UPDATE')
    expect(params?.[1]).toBe('m1')
    expect(params?.[2]).toBe(ENDPOINT)
    expect(params?.[3]).toBe('chave-p256dh')
    expect(params?.[4]).toBe('chave-auth')
    expect(params?.[5]).toBe('vitest')
  })

  it('aceita assinatura sem chaves (contrato opcional)', async () => {
    vi.mocked(query).mockResolvedValueOnce([])

    const response = await subscribePushHandler(
      makeContext({
        headers: { authorization: `Bearer ${createAccessToken('m1')}` },
        body: { endpoint: ENDPOINT },
      }),
    )
    expect(response.status).toBe(201)
    expect(vi.mocked(query).mock.calls[0]?.[1]?.[3]).toBeNull()
  })
})

describe('DELETE /push/subscriptions (unsubscribePush)', () => {
  it('exige token de acesso (401)', async () => {
    const response = await unsubscribePushHandler(makeContext({ body: { endpoint: ENDPOINT } }))
    expect(response.status).toBe(401)
  })

  it('exige o endpoint no corpo (400)', async () => {
    const response = await unsubscribePushHandler(
      makeContext({
        method: 'DELETE',
        headers: { authorization: `Bearer ${createAccessToken('m1')}` },
        body: {},
      }),
    )
    expect(response.status).toBe(400)
  })

  it('remove a assinatura do membro e responde 204', async () => {
    vi.mocked(query).mockResolvedValueOnce([])

    const response = await unsubscribePushHandler(
      makeContext({
        method: 'DELETE',
        headers: { authorization: `Bearer ${createAccessToken('m1')}` },
        body: { endpoint: ENDPOINT },
      }),
    )

    expect(response.status).toBe(204)
    const [sql, params] = vi.mocked(query).mock.calls[0]
    expect(sql).toContain('DELETE FROM push_subscriptions')
    expect(sql).toContain('member_id = $2')
    expect(params).toEqual([ENDPOINT, 'm1'])
  })

  it('é idempotente (204 mesmo sem linha)', async () => {
    vi.mocked(query).mockResolvedValueOnce([])

    const response = await unsubscribePushHandler(
      makeContext({
        method: 'DELETE',
        headers: { authorization: `Bearer ${createAccessToken('m1')}` },
        body: { endpoint: 'https://fcm.googleapis.com/fcm/send/qualquer' },
      }),
    )
    expect(response.status).toBe(204)
  })
})
