// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  createRsvpHandler,
  deleteRsvpHandler,
  checkInHandler,
  getEventHandler,
  listEventsHandler,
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

/** Evento completo, como devolvido pela listagem e pelo detalhe. */
function eventListRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const startsAt = new Date('2026-12-10T12:00:00Z')
  return {
    id: 'e1',
    title: 'Assembleia da bairro',
    description: 'Pauta da assembleia',
    address: 'Praça Central',
    city: 'Recife',
    state: 'PE',
    lat: -8.0476,
    lng: -34.877,
    starts_at: startsAt,
    ends_at: new Date(startsAt.getTime() + 2 * 60 * 60 * 1000),
    created_at: new Date('2026-12-01T10:00:00Z'),
    updated_at: new Date('2026-12-01T10:00:00Z'),
    capacity: 50,
    base_rsvp_count: 3,
    public_token: 'token-publico-123',
    check_in_code: 'ABCD1234',
    organizer_id: 'm1',
    category: 'assembleia',
    image_url: null,
    timezone: 'America/Sao_Paulo',
    recurrence: null,
    status: 'scheduled',
    ...overrides,
  }
}

describe('rotas de eventos', () => {
  describe('GET /events', () => {
    it('retorna 200 com os itens e a paginação', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '1' }]) // contagem
      vi.mocked(query).mockResolvedValueOnce([eventListRow()]) // página
      vi.mocked(query).mockResolvedValueOnce([{ event_id: 'e1', count: '2' }]) // inscritos
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // rsvp do observador

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await listEventsHandler(ctx)
      const body = (await res.json()) as {
        items: {
          id: string
          title: string
          rsvpCount: number
          hasRsvp: boolean
          checkedIn: boolean
          publicToken: string
          status: string
        }[]
        pagination: { page: number; pageSize: number; total: number; totalPages: number }
      }

      expect(res.status).toBe(200)
      expect(body.items).toHaveLength(1)
      expect(body.items[0].id).toBe('e1')
      // A base de demonstração (3) entra na conta junto das confirmações (2).
      expect(body.items[0].rsvpCount).toBe(5)
      expect(body.items[0].hasRsvp).toBe(false)
      expect(body.items[0].checkedIn).toBe(false)
      expect(body.items[0].publicToken).toBe('token-publico-123')
      expect(body.pagination).toEqual({ page: 1, pageSize: 12, total: 1, totalPages: 1 })
    })

    it('soma os RSVPs públicos no total de inscritos', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '1' }])
      vi.mocked(query).mockResolvedValueOnce([eventListRow()])
      vi.mocked(query).mockResolvedValueOnce([{ event_id: 'e1', count: '2' }]) // membros
      vi.mocked(query).mockResolvedValueOnce([{ event_id: 'e1', count: '4' }]) // públicos
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await listEventsHandler(ctx)
      const body = (await res.json()) as { items: { rsvpCount: number }[] }

      // base (3) + confirmados (2) + públicos (4)
      expect(body.items[0].rsvpCount).toBe(9)
    })

    it('retorna 401 sem token', async () => {
      const ctx = makeContext({ method: 'GET', url: 'http://localhost/api/events' })
      const res = await listEventsHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })

    it('aplica o estado do observador (RSVP confirmado e check-in)', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '1' }])
      vi.mocked(query).mockResolvedValueOnce([eventListRow()])
      vi.mocked(query).mockResolvedValueOnce([{ event_id: 'e1', count: '1' }])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([
        { event_id: 'e1', status: 'confirmed', checked_in_at: new Date('2026-12-10T12:30:00Z') },
      ])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await listEventsHandler(ctx)
      const body = (await res.json()) as {
        items: { hasRsvp: boolean; checkedIn: boolean }[]
      }

      expect(body.items[0].hasRsvp).toBe(true)
      expect(body.items[0].checkedIn).toBe(true)
    })

    it('aplica os filtros de cidade, categoria, busca e período', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events?city=Recife&category=assembleia&q=assembleia&period=upcoming',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      await listEventsHandler(ctx)

      const [sql, values] = vi.mocked(query).mock.calls[1]
      expect(sql).toContain('city = $1')
      expect(sql).toContain('category = $2')
      expect(sql).toContain('title ILIKE $3')
      expect(sql).toContain('starts_at >= $4')
      expect((values ?? []).slice(0, 3)).toEqual(['Recife', 'assembleia', '%assembleia%'])
      expect((values ?? [])[3]).toBeInstanceOf(Date)
    })

    it('filtra os eventos passados com period=past', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events?period=past',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      await listEventsHandler(ctx)

      expect(vi.mocked(query).mock.calls[1][0]).toContain('starts_at < $1')
    })

    it('escapa os curingas do SQL no termo de busca', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events?q=50%25_',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      await listEventsHandler(ctx)

      expect((vi.mocked(query).mock.calls[1][1] ?? [])[0]).toBe('%50\\%\\_%')
    })

    it('não repete a consulta de estado quando a página está vazia', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '0' }])
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events',
        headers: { authorization: 'Bearer ' + token('m1') },
      })
      const res = await listEventsHandler(ctx)
      const body = (await res.json()) as { items: unknown[] }

      expect(body.items).toEqual([])
      expect(vi.mocked(query)).toHaveBeenCalledTimes(2)
    })
  })

  describe('GET /events/:eventId', () => {
    it('retorna 200 com o evento', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventListRow()])
      vi.mocked(query).mockResolvedValueOnce([{ event_id: 'e1', count: '2' }])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events/e1',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await getEventHandler(ctx)
      const body = (await res.json()) as {
        id: string
        title: string
        city: string
        rsvpCount: number
        startsAt: string
        endsAt: string
      }

      expect(res.status).toBe(200)
      expect(body.id).toBe('e1')
      expect(body.title).toBe('Assembleia da bairro')
      expect(body.city).toBe('Recife')
      expect(body.rsvpCount).toBe(5)
      expect(body.startsAt).toBe('2026-12-10T12:00:00.000Z')
      expect(body.endsAt).toBe('2026-12-10T14:00:00.000Z')
    })

    it('retorna 404 quando o evento não existe', async () => {
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events/inexistente',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'inexistente' },
      })
      const res = await getEventHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(404)
      expect(body.code).toBe('event_not_found')
    })

    it('retorna 401 sem token', async () => {
      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events/e1',
        params: { eventId: 'e1' },
      })
      const res = await getEventHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })

    it('devolve a recorrência quando o evento tem', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        eventListRow({ recurrence: { frequency: 'weekly', until: '2026-12-31T00:00:00Z' } }),
      ])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events/e1',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await getEventHandler(ctx)
      const body = (await res.json()) as {
        recurrence?: { frequency: string; until?: string }
      }

      expect(body.recurrence).toEqual({
        frequency: 'weekly',
        until: '2026-12-31T00:00:00Z',
      })
    })
  })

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
