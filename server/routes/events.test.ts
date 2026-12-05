// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  createRsvpHandler,
  deleteRsvpHandler,
  checkInHandler,
} from './events.js'
import { createAccessToken } from '../lib/auth.js'
import { query } from '../lib/db.js'
import type { RouteContext } from '../lib/types.js'

vi.mock('../lib/env.js', () => ({
  parseEnv: vi.fn(() => ({
    ok: true,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      DATABASE_URL: 'postgresql://u:p@host/db?sslmode=verify-full',
      RESEND_API_KEY: 're_test_1234567890abcdef',
      EMAIL_FROM: 'contato@lulafreire.com.br',
      SESSION_SECRET: 'teste-de-sessao-com-mais-de-32-caracteres',
    },
  })),
  getEnv: vi.fn(() => ({
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    DATABASE_URL: 'postgresql://u:p@host/db?sslmode=verify-full',
    RESEND_API_KEY: 're_test_1234567890abcdef',
    EMAIL_FROM: 'contato@lulafreire.com.br',
    SESSION_SECRET: 'teste-de-sessao-com-mais-de-32-caracteres',
  })),
}))

vi.mock('../lib/db.js', () => ({
  query: vi.fn(),
  getPool: vi.fn(() => ({
    connect: vi.fn(() => ({
      query: vi.fn(),
      release: vi.fn(),
    })),
  })),
  withTransaction: vi.fn(async (_pool: unknown, callback: (client: unknown) => Promise<unknown>) => {
    const client = {
      query: vi.fn(),
      release: vi.fn(),
    }
    await client.query('begin')
    const result = await callback(client)
    await client.query('commit')
    return result
  }),
}))

function makeContext(overrides: {
  method?: string
  url?: string
  headers?: Record<string, string>
  body?: Record<string, unknown>
  params?: Record<string, string>
} = {}): RouteContext {
  const method = overrides.method ?? 'POST'
  const url = new URL(overrides.url ?? 'http://localhost/api/events/e1/rsvps')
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

function token(memberId: string): string {
  return createAccessToken(memberId)
}

function eventRow(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const now = new Date()
  const startsAt = new Date(now.getTime() - 30 * 60 * 1000) // começou há 30 min
  return {
    id: 'e1',
    title: 'Evento Teste',
    starts_at: startsAt,
    ends_at: new Date(startsAt.getTime() + 2 * 60 * 60 * 1000),
    capacity: 10,
    base_rsvp_count: 0,
    status: 'scheduled',
    check_in_code: 'ABCD1234',
    ...overrides,
  }
}

function rsvpRow(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: 'rsvp1',
    event_id: 'e1',
    member_id: 'm1',
    status: 'confirmed',
    checked_in_at: null,
    ...overrides,
  }
}

describe('rotas de eventos', () => {
  describe('POST /events/:eventId/rsvps', () => {
    it('confirma presença e retorna 200', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([]) // findRsvp (não existe)
      vi.mocked(query).mockResolvedValueOnce([{ count: '0' }]) // confirmedRsvpCount
      vi.mocked(query).mockResolvedValueOnce([]) // INSERT rsvp
      vi.mocked(query).mockResolvedValueOnce([]) // INSERT engagement

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await createRsvpHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(200)
      expect(body.code).toBe('rsvp_confirmed')
    })

    it('retorna 409 quando vagas esgotadas', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([]) // findRsvp
      vi.mocked(query).mockResolvedValueOnce([{ count: '10' }]) // confirmedRsvpCount (capacity = 10)

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await createRsvpHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(409)
      expect(body.code).toBe('event_full')
    })

    it('é idempotente: confirmação duplicada retorna 200', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([rsvpRow()]) // findRsvp (já confirmado)

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await createRsvpHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(200)
      expect(body.code).toBe('rsvp_already_confirmed')
    })
  })

  describe('DELETE /events/:eventId/rsvps', () => {
    it('cancela presença e retorna 200', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([rsvpRow()]) // findRsvp (confirmado)
      vi.mocked(query).mockResolvedValueOnce([]) // UPDATE cancelled

      const ctx = makeContext({
        method: 'DELETE',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await deleteRsvpHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(200)
      expect(body.code).toBe('rsvp_cancelled')
    })

    it('é idempotente: cancelamento duplicado retorna 200', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([
        rsvpRow({ status: 'cancelled' }),
      ]) // findRsvp (já cancelado)

      const ctx = makeContext({
        method: 'DELETE',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await deleteRsvpHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(200)
      expect(body.code).toBe('rsvp_already_cancelled')
    })
  })

  describe('POST /events/:eventId/check-ins', () => {
    it('faz check-in e retorna 200', async () => {
      const now = new Date('2026-12-10T10:30:00Z')
      vi.useFakeTimers().setSystemTime(now)

      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([rsvpRow()]) // findRsvp (confirmado, sem check-in)
      vi.mocked(query).mockResolvedValueOnce([]) // UPDATE checked_in_at
      vi.mocked(query).mockResolvedValueOnce([]) // INSERT engagement

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await checkInHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(200)
      expect(body.code).toBe('check_in_done')
      vi.useRealTimers()
    })

    it('retorna 409 quando check-in já foi feito', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([
        rsvpRow({ checked_in_at: new Date().toISOString() }),
      ]) // findRsvp (já fez check-in)

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await checkInHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(200)
      expect(body.code).toBe('check_in_already_done')
    })

    it('retorna 409 quando janela de check-in está fechada (antes)', async () => {
      const eventAntes = eventRow({
        starts_at: new Date('2026-12-10T14:00:00Z'), // começa daqui a 4h
      })
      vi.mocked(query).mockResolvedValueOnce([eventAntes])

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await checkInHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(409)
      expect(body.code).toBe('check_in_window_closed')
    })

    it('rejeita código de check-in inválido', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([rsvpRow()]) // findRsvp

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
        body: { code: 'ERRADO' },
      })
      const res = await checkInHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(409)
      expect(body.code).toBe('invalid_check_in_code')
    })
  })
})
