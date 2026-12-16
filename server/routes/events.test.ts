// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  cancelEventHandler,
  createEventHandler,
  createRsvpHandler,
  deleteRsvpHandler,
  checkInHandler,
  getEventHandler,
  listEventAttendeesHandler,
  listEventsHandler,
  updateEventHandler,
} from './events.js'
import { createAccessToken } from '../lib/auth.js'
import { query } from '../lib/db.js'
import { sendEmail } from '../lib/email.js'
import type { RouteContext } from '../lib/types.js'

const { clientQuery } = vi.hoisted(() => ({ clientQuery: vi.fn() }))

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
  getPool: vi.fn(() => ({ connect: vi.fn() })),
  // O cliente da transação é o mesmo em todas as chamadas: assim o teste
  // consegue inspecionar as instruções gravadas.
  withTransaction: vi.fn(
    async (_pool: unknown, callback: (client: unknown) => Promise<unknown>) =>
      callback({ query: clientQuery, release: vi.fn() }),
  ),
}))

// O envio de e-mail é externo (rede) — sempre dublê nos testes de rota; o
// builder continua real para o shape do `EmailMessage` seguir sendo validado.
vi.mock('../lib/email.js', () => ({
  sendEmail: vi.fn(),
  rsvpConfirmationEmail: (input: { to: string; eventTitle: string }) => ({
    to: input.to,
    subject: input.eventTitle,
    html: '',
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
  clientQuery.mockResolvedValue({ rowCount: 1, rows: [] })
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
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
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
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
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
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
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
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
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
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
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
    it('confirma presença e retorna o Event atualizado (capacidade atômica, C2.1)', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([]) // findRsvp (não existe)
      // Dentro da transação: SELECT FOR UPDATE + contagem + INSERTs.
      clientQuery
        .mockResolvedValueOnce({ rows: [{ capacity: 10, base_rsvp_count: 0 }] }) // lock do evento
        .mockResolvedValueOnce({ rows: [{ count: '0' }] }) // confirmações
        .mockResolvedValueOnce({ rows: [] }) // INSERT rsvp
        .mockResolvedValueOnce({ rows: [] }) // INSERT engagement_events
        .mockResolvedValueOnce({ rows: [] }) // UPDATE engagement_points
      vi.mocked(query).mockResolvedValueOnce([
        { email: 'ana@exemplo.com', name: 'Ana Silva' },
      ]) // destinatária do e-mail de confirmação
      vi.mocked(query).mockResolvedValueOnce([eventListRow()]) // evento da resposta
      vi.mocked(query).mockResolvedValueOnce([]) // contagem de inscritos
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
      vi.mocked(query).mockResolvedValueOnce([
        { event_id: 'e1', status: 'confirmed', checked_in_at: null },
      ]) // RSVP do observador

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await createRsvpHandler(ctx)
      const body = (await res.json()) as { id: string; hasRsvp: boolean }

      expect(res.status).toBe(200)
      expect(body.id).toBe('e1')
      expect(body.hasRsvp).toBe(true)

      // Atomicidade: lock de linha + contagem + inserção na MESMA transação.
      const sqls = clientQuery.mock.calls.map(([sql]) => sql as string)
      expect(sqls[0]).toContain('FOR UPDATE')
      expect(sqls[1]).toContain("status = 'confirmed'")
      expect(sqls[2]).toContain('INSERT INTO rsvps')

      // C2.2: a confirmação nova dispara o e-mail para a titular.
      expect(vi.mocked(sendEmail)).toHaveBeenCalledTimes(1)
      expect(vi.mocked(sendEmail)).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'ana@exemplo.com', subject: expect.stringContaining('Evento') }),
      )
    })

    it('com vagas esgotadas, entra na fila de espera sem pontuar (C2.3)', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([]) // findRsvp
      clientQuery
        .mockResolvedValueOnce({ rows: [{ capacity: 10, base_rsvp_count: 0 }] }) // lock do evento
        .mockResolvedValueOnce({ rows: [{ count: '10' }] }) // confirmações (lotado)
        .mockResolvedValueOnce({ rows: [] }) // INSERT rsvp (status='waiting')
      vi.mocked(query).mockResolvedValueOnce([eventListRow()]) // evento da resposta
      vi.mocked(query).mockResolvedValueOnce([]) // contagem de inscritos
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila
      vi.mocked(query).mockResolvedValueOnce([
        { event_id: 'e1', status: 'waiting', checked_in_at: null },
      ]) // RSVP do observador (na fila)

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await createRsvpHandler(ctx)
      const body = (await res.json()) as { id: string; hasWaitlist: boolean }

      expect(res.status).toBe(200)
      expect(body.id).toBe('e1')
      expect(body.hasWaitlist).toBe(true)

      // A fila entra com status 'waiting' e não pontua (o +5 nasce na promoção).
      const sqls = clientQuery.mock.calls.map(([sql]) => sql as string)
      expect(sqls[2]).toContain("'waiting'")
      expect(sqls.some((sql) => sql.includes('engagement_events'))).toBe(false)
      // Lotado não envia e-mail — a promoção é que confirma.
      expect(vi.mocked(sendEmail)).not.toHaveBeenCalled()
    })

    it('é idempotente: confirmação duplicada retorna o Event (sem duplicar pontos)', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([rsvpRow()]) // findRsvp (já confirmado)
      vi.mocked(query).mockResolvedValueOnce([eventListRow()]) // evento da resposta
      vi.mocked(query).mockResolvedValueOnce([]) // contagem de inscritos
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
      vi.mocked(query).mockResolvedValueOnce([
        { event_id: 'e1', status: 'confirmed', checked_in_at: null },
      ]) // RSVP do observador

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await createRsvpHandler(ctx)
      const body = (await res.json()) as { id: string; hasRsvp: boolean }

      expect(res.status).toBe(200)
      expect(body.id).toBe('e1')
      expect(body.hasRsvp).toBe(true)
    })
  })

  describe('DELETE /events/:eventId/rsvps', () => {
    it('cancela presença e retorna o Event atualizado (sem fila para promover)', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([rsvpRow()]) // findRsvp (confirmado)
      // Dentro da transação: lock do evento + cancelamento + promoção (sem fila).
      clientQuery
        .mockResolvedValueOnce({ rows: [{ id: 'e1' }] }) // lock do evento
        .mockResolvedValueOnce({ rows: [] }) // UPDATE cancelled
        .mockResolvedValueOnce({ rows: [] }) // promoção (sem fila → sem linhas)
      vi.mocked(query).mockResolvedValueOnce([eventListRow()]) // evento da resposta
      vi.mocked(query).mockResolvedValueOnce([]) // contagem de inscritos
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
      vi.mocked(query).mockResolvedValueOnce([
        { event_id: 'e1', status: 'cancelled', checked_in_at: null },
      ]) // RSVP do observador

      const ctx = makeContext({
        method: 'DELETE',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await deleteRsvpHandler(ctx)
      const body = (await res.json()) as { id: string; hasRsvp: boolean }

      expect(res.status).toBe(200)
      expect(body.id).toBe('e1')
      expect(body.hasRsvp).toBe(false)
      // Ninguém foi promovido: sem fila, sem e-mail.
      expect(vi.mocked(sendEmail)).not.toHaveBeenCalled()
    })

    it('promove o primeiro da fila quando um confirmado cancela (C2.3)', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([rsvpRow()]) // findRsvp (confirmado)
      clientQuery
        .mockResolvedValueOnce({ rows: [{ id: 'e1' }] }) // lock do evento
        .mockResolvedValueOnce({ rows: [] }) // UPDATE cancelled
        .mockResolvedValueOnce({ rows: [{ member_id: 'm2' }] }) // promoção FIFO
        .mockResolvedValueOnce({ rows: [] }) // engagement do promovido
        .mockResolvedValueOnce({ rows: [] }) // update de pontos do promovido
      vi.mocked(query).mockResolvedValueOnce([
        { email: 'bruno@exemplo.com', name: 'Bruno Costa' },
      ]) // e-mail do promovido
      vi.mocked(query).mockResolvedValueOnce([eventListRow()]) // evento da resposta
      vi.mocked(query).mockResolvedValueOnce([]) // contagem de inscritos
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
      vi.mocked(query).mockResolvedValueOnce([
        { event_id: 'e1', status: 'cancelled', checked_in_at: null },
      ]) // RSVP do observador

      const ctx = makeContext({
        method: 'DELETE',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await deleteRsvpHandler(ctx)
      expect(res.status).toBe(200)

      // A promoção é UPDATE … FIFO (subquery ORDER BY created_at) e pontua.
      const sqls = clientQuery.mock.calls.map(([sql]) => sql as string)
      const promocao = sqls.findIndex((sql) => sql.includes("status = 'confirmed'"))
      expect(promocao).toBeGreaterThan(0)
      expect(sqls[promocao]).toContain('ORDER BY created_at ASC')
      expect(sqls.some((sql) => sql.includes('engagement_events'))).toBe(true)
      expect(vi.mocked(sendEmail)).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'bruno@exemplo.com' }),
      )
    })

    it('é idempotente: cancelamento duplicado retorna o Event', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([
        rsvpRow({ status: 'cancelled' }),
      ]) // findRsvp (já cancelado)
      vi.mocked(query).mockResolvedValueOnce([eventListRow()]) // evento da resposta
      vi.mocked(query).mockResolvedValueOnce([]) // contagem de inscritos
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
      vi.mocked(query).mockResolvedValueOnce([
        { event_id: 'e1', status: 'cancelled', checked_in_at: null },
      ]) // RSVP do observador

      const ctx = makeContext({
        method: 'DELETE',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await deleteRsvpHandler(ctx)
      const body = (await res.json()) as { id: string; hasRsvp: boolean }

      expect(res.status).toBe(200)
      expect(body.id).toBe('e1')
      expect(body.hasRsvp).toBe(false)
    })
  })

  describe('POST /events/:eventId/check-ins', () => {
    it('faz check-in e retorna o Event com checkedIn', async () => {
      const now = new Date('2026-12-10T10:30:00Z')
      vi.useFakeTimers().setSystemTime(now)

      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([rsvpRow()]) // findRsvp (confirmado, sem check-in)
      // UPDATE do RSVP e as 2 queries de engajamento rodam na transação (clientQuery).
      vi.mocked(query).mockResolvedValueOnce([eventListRow()]) // evento da resposta
      vi.mocked(query).mockResolvedValueOnce([]) // contagem de inscritos
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
      vi.mocked(query).mockResolvedValueOnce([
        { event_id: 'e1', status: 'confirmed', checked_in_at: now.toISOString() },
      ]) // RSVP do observador

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await checkInHandler(ctx)
      const body = (await res.json()) as { id: string; checkedIn: boolean }

      expect(res.status).toBe(200)
      expect(body.id).toBe('e1')
      expect(body.checkedIn).toBe(true)
      vi.useRealTimers()
    })

    it('é idempotente: check-in duplicado retorna o Event', async () => {
      vi.mocked(query).mockResolvedValueOnce([eventRow()]) // findActiveEvent
      vi.mocked(query).mockResolvedValueOnce([
        rsvpRow({ checked_in_at: new Date().toISOString() }),
      ]) // findRsvp (já fez check-in)
      vi.mocked(query).mockResolvedValueOnce([eventListRow()]) // evento da resposta
      vi.mocked(query).mockResolvedValueOnce([]) // contagem de inscritos
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
      vi.mocked(query).mockResolvedValueOnce([
        { event_id: 'e1', status: 'confirmed', checked_in_at: new Date().toISOString() },
      ]) // RSVP do observador

      const ctx = makeContext({
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await checkInHandler(ctx)
      const body = (await res.json()) as { id: string; checkedIn: boolean }

      expect(res.status).toBe(200)
      expect(body.id).toBe('e1')
      expect(body.checkedIn).toBe(true)
    })

    it('retorna 409 quando janela de check-in está fechada (antes)', async () => {
      const eventAntes = eventRow({
        starts_at: new Date(Date.now() + 4 * 60 * 60 * 1000), // começa daqui a 4h (relativo — não vence)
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

/** Instruções gravadas pela transação (na ordem em que foram executadas). */
function writtenSql(): string[] {
  return clientQuery.mock.calls.map((call) => String(call[0]))
}

/** Valores gravados pela instrução cujo SQL contém o trecho informado. */
function writtenValues(fragment: string): unknown[] {
  const call = clientQuery.mock.calls.find((entry) => String(entry[0]).includes(fragment))
  return (call?.[1] ?? []) as unknown[]
}

/** Corpo válido de criação/edição de evento (`EventInput` do contrato). */
function eventInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    title: 'Assembleia da bairro',
    description: 'Pauta completa da assembleia',
    address: 'Praça Central',
    city: 'Recife',
    state: 'PE',
    lat: -8.0476,
    lng: -34.877,
    startsAt: '2026-12-20T12:00:00.000Z',
    capacity: 50,
    category: 'assembleia',
    timezone: 'America/Sao_Paulo',
    ...overrides,
  }
}

/** Resposta do papel do ator (`requireOrganizer` consulta o papel no banco). */
function actorRole(role: string): void {
  vi.mocked(query).mockResolvedValueOnce([{ id: 'm1', name: 'Ana', role }])
}

describe('gestão de eventos (organização/admin)', () => {
  describe('POST /events', () => {
    it('cria o evento e devolve 201', async () => {
      actorRole('admin')
      // A resposta é relida da gravação (Event completo do contrato) — o fixture
      // simula o evento recém-criado: sem RSVPs e sem fila.
      vi.mocked(query).mockResolvedValueOnce([eventListRow({ base_rsvp_count: 0 })]) // evento da resposta
      vi.mocked(query).mockResolvedValueOnce([]) // contagem de inscritos
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila
      vi.mocked(query).mockResolvedValueOnce([]) // RSVP do observador (organizador ainda sem RSVP)

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/events',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: eventInput(),
      })
      const res = await createEventHandler(ctx)
      const body = (await res.json()) as {
        id: string
        title: string
        city: string
        state: string
        status: string
        rsvpCount: number
        waitlistCount: number
        hasWaitlist: boolean
        publicToken: string
        checkInCode: string
        organizerId: string
        startsAt: string
      }

      expect(res.status).toBe(201)
      expect(body.status).toBe('scheduled')
      // Evento recém-criado: sem inscritos e sem fila (campos obrigatórios no contrato).
      expect(body.rsvpCount).toBe(0)
      expect(body.waitlistCount).toBe(0)
      expect(body.hasWaitlist).toBe(false)
      // O token público e o código de check-in têm o tamanho mínimo do contrato.
      expect(body.publicToken.length).toBeGreaterThanOrEqual(8)
      expect(body.checkInCode.length).toBeGreaterThanOrEqual(4)

      const sql = writtenSql().join('\n')
      expect(sql).toContain('INSERT INTO events')
      expect(sql).toContain('INSERT INTO audit_log')
      expect(writtenValues('INSERT INTO audit_log')[4]).toBe('event.create')
    })

    it('devolve 403 para o militante comum', async () => {
      actorRole('militante')

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/events',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: eventInput(),
      })
      const res = await createEventHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(403)
      expect(body.code).toBe('forbidden')
      expect(clientQuery).not.toHaveBeenCalled()
    })

    it('aceita o coordenador como organização', async () => {
      actorRole('coordenador')
      vi.mocked(query).mockResolvedValueOnce([eventListRow()]) // evento da resposta
      vi.mocked(query).mockResolvedValueOnce([]) // contagem de inscritos
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila
      vi.mocked(query).mockResolvedValueOnce([]) // RSVP do observador

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/events',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: eventInput(),
      })
      const res = await createEventHandler(ctx)

      expect(res.status).toBe(201)
    })

    it('devolve 401 sem token', async () => {
      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/events',
        body: eventInput(),
      })
      const res = await createEventHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })

    it('recusa evento sem título válido', async () => {
      actorRole('admin')

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/events',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: eventInput({ title: 'ab' }),
      })
      const res = await createEventHandler(ctx)

      expect(res.status).toBe(400)
      expect(clientQuery).not.toHaveBeenCalled()
    })

    it('recusa evento que termina antes de começar', async () => {
      actorRole('admin')

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/events',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: eventInput({ endsAt: '2026-12-19T12:00:00.000Z' }),
      })
      const res = await createEventHandler(ctx)

      expect(res.status).toBe(400)
    })

    it('recusa categoria inválida', async () => {
      actorRole('admin')

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/events',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: eventInput({ category: 'balada' }),
      })
      const res = await createEventHandler(ctx)

      expect(res.status).toBe(400)
    })

    it('F2 — cria evento com área e notifica interessados + vizinhos (200 km)', async () => {
      actorRole('admin')
      vi.mocked(query).mockResolvedValueOnce([eventListRow({ base_rsvp_count: 0, area_slug: 'cultura' })]) // evento da resposta
      vi.mocked(query).mockResolvedValueOnce([]) // contagem de inscritos
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila
      vi.mocked(query).mockResolvedValueOnce([]) // RSVP do observador
      vi.mocked(query).mockResolvedValueOnce([
        { member_id: 'm2' },
        { member_id: 'm3' },
      ]) // interessados na área (cultura)
      vi.mocked(query).mockResolvedValueOnce([]) // INSERT da notificação de m2
      vi.mocked(query).mockResolvedValueOnce([]) // INSERT da notificação de m3
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm4' }]) // vizinhos no raio de 200 km
      vi.mocked(query).mockResolvedValueOnce([]) // INSERT da notificação de m4

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/events',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: eventInput({ area: 'cultura' }),
      })
      const res = await createEventHandler(ctx)
      const body = (await res.json()) as { area?: string }

      expect(res.status).toBe(201)
      expect(body.area).toBe('cultura')

      // O INSERT do evento carrega a área.
      expect(writtenValues('INSERT INTO events')).toContain('cultura')

      // Notificações: m2/m3 por interesse, m4 por proximidade (URL do detalhe).
      const notificacoes = vi
        .mocked(query)
        .mock.calls.filter((call) => String(call[0]).includes('INSERT INTO notifications'))
      expect(notificacoes).toHaveLength(3)
      const interessados = notificacoes.filter((call) =>
        String((call[1] as unknown[])?.[2]).includes('evento_interesse'),
      )
      const vizinhos = notificacoes.filter((call) =>
        String((call[1] as unknown[])?.[2]).includes('evento_proximidade'),
      )
      expect(interessados).toHaveLength(2)
      expect(vizinhos).toHaveLength(1)
      // O 5º parâmetro do INSERT é a URL de destino (índice 4 do array de valores).
      expect(String((notificacoes[0][1] as unknown[])?.[4])).toContain('/eventos/')
    })

    it('F2 — recusa área inválida', async () => {
      actorRole('admin')

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/events',
        headers: { authorization: 'Bearer ' + token('m1') },
        body: eventInput({ area: 'futebol' }),
      })
      const res = await createEventHandler(ctx)

      expect(res.status).toBe(400)
      expect(clientQuery).not.toHaveBeenCalled()
    })
  })

  describe('PUT /events/:eventId', () => {
    it('atualiza o evento e devolve 200', async () => {
      actorRole('admin')
      vi.mocked(query).mockResolvedValueOnce([eventListRow()]) // evento atual
      vi.mocked(query).mockResolvedValueOnce([eventListRow({ title: 'Título novo' })]) // evento atualizado
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos confirmados
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
      vi.mocked(query).mockResolvedValueOnce([]) // rsvp do observador

      const ctx = makeContext({
        method: 'PUT',
        url: 'http://localhost/api/events/e1',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
        body: eventInput({ title: 'Título novo' }),
      })
      const res = await updateEventHandler(ctx)
      const body = (await res.json()) as { title: string; rsvpCount: number }

      expect(res.status).toBe(200)
      expect(body.title).toBe('Título novo')
      expect(body.rsvpCount).toBe(3)
      expect(writtenSql().join('\n')).toContain('UPDATE events')
      expect(writtenValues('INSERT INTO audit_log')[4]).toBe('event.update')
    })

    it('devolve 404 quando o evento não existe', async () => {
      actorRole('admin')
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'PUT',
        url: 'http://localhost/api/events/e9',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e9' },
        body: eventInput(),
      })
      const res = await updateEventHandler(ctx)
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(404)
      expect(body.code).toBe('event_not_found')
    })

    it('devolve 403 para o militante comum', async () => {
      actorRole('militante')

      const ctx = makeContext({
        method: 'PUT',
        url: 'http://localhost/api/events/e1',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
        body: eventInput(),
      })
      const res = await updateEventHandler(ctx)

      expect(res.status).toBe(403)
    })
  })

  describe('POST /events/:eventId/cancellation', () => {
    it('cancela o evento e devolve 200', async () => {
      actorRole('admin')
      vi.mocked(query).mockResolvedValueOnce([eventListRow()]) // evento atual
      vi.mocked(query).mockResolvedValueOnce([eventListRow({ status: 'cancelled' })]) // evento atualizado
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos confirmados
      vi.mocked(query).mockResolvedValueOnce([]) // inscritos públicos
      vi.mocked(query).mockResolvedValueOnce([]) // contagem da fila (C2.3)
      vi.mocked(query).mockResolvedValueOnce([]) // rsvp do observador

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/events/e1/cancellation',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await cancelEventHandler(ctx)
      const body = (await res.json()) as { status: string }

      expect(res.status).toBe(200)
      expect(body.status).toBe('cancelled')
      const sql = writtenSql().join('\n')
      expect(sql).toContain("status = 'cancelled'")
      expect(sql).toContain('INSERT INTO audit_log')
      expect(writtenValues('INSERT INTO audit_log')[4]).toBe('event.cancel')
    })

    it('devolve 404 quando o evento não existe', async () => {
      actorRole('admin')
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'POST',
        url: 'http://localhost/api/events/e9/cancellation',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e9' },
      })
      const res = await cancelEventHandler(ctx)

      expect(res.status).toBe(404)
    })
  })

  describe('GET /events/:eventId/attendees', () => {
    it('lista os inscritos de membros e públicos, do mais recente ao mais antigo', async () => {
      actorRole('admin')
      vi.mocked(query).mockResolvedValueOnce([{ id: 'e1' }]) // evento existe
      vi.mocked(query).mockResolvedValueOnce([
        {
          id: 'rsvp1',
          status: 'confirmed',
          created_at: new Date('2026-12-01T10:00:00Z'),
          checked_in_at: new Date('2026-12-01T11:00:00Z'),
          name: 'Ana Souza',
          email: 'ana.souza@militancia.org',
        },
      ])
      vi.mocked(query).mockResolvedValueOnce([
        {
          id: 'pub1',
          name: 'Visitante',
          email: 'visitante@example.org',
          phone: '11999999999',
          created_at: new Date('2026-12-02T10:00:00Z'),
        },
      ])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events/e1/attendees',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await listEventAttendeesHandler(ctx)
      const body = (await res.json()) as {
        id: string
        name: string
        source: string
        status: string
        registeredAt: string
        checkedInAt?: string
        email?: string
        phone?: string
      }[]

      expect(res.status).toBe(200)
      expect(body).toHaveLength(2)
      // O mais recente primeiro: a inscrição pública (02/12) vem antes da de membro.
      expect(body[0].source).toBe('public')
      expect(body[0].name).toBe('Visitante')
      expect(body[0].phone).toBe('11999999999')
      expect(body[1].source).toBe('member')
      expect(body[1].name).toBe('Ana Souza')
      expect(body[1].email).toBe('ana.souza@militancia.org')
      expect(body[1].status).toBe('confirmed')
      expect(body[1].checkedInAt).toBe('2026-12-01T11:00:00.000Z')
    })

    it('devolve 404 quando o evento não existe', async () => {
      actorRole('admin')
      vi.mocked(query).mockResolvedValueOnce([])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events/e9/attendees',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e9' },
      })
      const res = await listEventAttendeesHandler(ctx)

      expect(res.status).toBe(404)
    })

    it('devolve 403 para o militante comum', async () => {
      actorRole('militante')

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/events/e1/attendees',
        headers: { authorization: 'Bearer ' + token('m1') },
        params: { eventId: 'e1' },
      })
      const res = await listEventAttendeesHandler(ctx)

      expect(res.status).toBe(403)
    })
  })
})
