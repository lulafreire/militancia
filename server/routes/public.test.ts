// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { createPublicRsvpHandler, getPublicEventHandler, resetPublicRsvpRateLimit } from './public.js'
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

// O envio de e-mail é externo (rede) — sempre dublê nos testes de rota.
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
  const method = overrides.method ?? 'GET'
  const url = new URL(overrides.url ?? 'http://localhost/api/public/events/token-publico-1')
  const headers = new Headers(overrides.headers ?? {})
  const request = new Request(url.toString(), { method, headers })
  return {
    request,
    url,
    path: url.pathname.replace(/^\/api/, ''),
    params: overrides.params ?? { publicToken: 'token-publico-1' },
    body: overrides.body,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  clientQuery.mockResolvedValue({ rowCount: 1, rows: [] })
  resetPublicRsvpRateLimit()
})

afterEach(() => {
  vi.restoreAllMocks()
})

function eventRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'e1',
    title: 'Assembleia de Bairro',
    description: 'Discussão sobre o orçamento participativo do distrito.',
    address: 'Rua das Flores, 100',
    city: 'São Paulo',
    state: 'SP',
    lat: -23.5505,
    lng: -46.6333,
    starts_at: new Date('2026-12-20T10:00:00Z'),
    ends_at: null,
    created_at: new Date('2026-12-01T10:00:00Z'),
    updated_at: new Date('2026-12-01T10:00:00Z'),
    capacity: 30,
    base_rsvp_count: 10,
    public_token: 'token-publico-1',
    check_in_code: 'CHK1',
    organizer_id: 'm5',
    category: 'assembleia',
    image_url: null,
    timezone: 'America/Sao_Paulo',
    recurrence: null,
    status: 'scheduled',
    ...overrides,
  }
}

function lockedEventRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'e1',
    title: 'Assembleia Pública',
    starts_at: new Date('2026-12-20T18:00:00Z'),
    timezone: 'America/Sao_Paulo',
    capacity: 30,
    base_rsvp_count: 10,
    status: 'scheduled',
    ...overrides,
  }
}

function insertedRsvpRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'pub-rsvp-1',
    event_id: 'e1',
    name: 'Visitante da Silva',
    email: 'visitante@example.org',
    phone: null,
    consent_given_at: new Date('2026-12-06T12:00:00Z'),
    consent_version: '2026-11-01',
    created_at: new Date('2026-12-06T12:00:00Z'),
    ...overrides,
  }
}

const validBody = {
  name: 'Visitante da Silva',
  email: 'Visitante@Example.Org',
  consent: true,
}

describe('rotas públicas de evento', () => {
  describe('GET /public/events/:publicToken', () => {
    it('devolve o evento do link sem exigir autenticação', async () => {
      vi.mocked(query)
        .mockResolvedValueOnce([eventRow()]) // evento pelo token
        .mockResolvedValueOnce([{ event_id: 'e1', count: '2' }]) // RSVPs de membros
        .mockResolvedValueOnce([{ event_id: 'e1', count: '3' }]) // RSVPs públicos
        .mockResolvedValueOnce([]) // contagem da fila (C2.3)

      const res = await getPublicEventHandler(makeContext())
      const body = (await res.json()) as Record<string, unknown>

      expect(res.status).toBe(200)
      expect(body.id).toBe('e1')
      // Sem observador autenticado: a página pública não tem presença marcada.
      expect(body.hasRsvp).toBe(false)
      expect(body.checkedIn).toBe(false)
      // base (10) + membros (2) + públicos (3) — as mesmas parcelas do mock.
      expect(body.rsvpCount).toBe(15)
      expect(body.checkInCode).toBe('CHK1')
      expect(body.publicToken).toBe('token-publico-1')
    })

    it('devolve 404 para token desconhecido', async () => {
      vi.mocked(query).mockResolvedValueOnce([])

      const res = await getPublicEventHandler(
        makeContext({ params: { publicToken: 'token-inexistente' } }),
      )
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(404)
      expect(body.code).toBe('event_not_found')
    })

    it('devolve evento cancelado com status cancelled (a página avisa)', async () => {
      vi.mocked(query)
        .mockResolvedValueOnce([eventRow({ status: 'cancelled' })])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]) // contagem da fila (C2.3)

      const res = await getPublicEventHandler(makeContext())
      const body = (await res.json()) as { status: string }

      expect(res.status).toBe(200)
      expect(body.status).toBe('cancelled')
    })
  })

  describe('POST /public/events/:publicToken/rsvps', () => {
    it('confirma presença sem login e devolve o PublicRsvp', async () => {
      clientQuery
        .mockResolvedValueOnce({ rowCount: 1, rows: [lockedEventRow()] }) // SELECT ... FOR UPDATE
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ count: '12' }] }) // contagem
        .mockResolvedValueOnce({ rowCount: 0, rows: [] }) // e-mail duplicado
        .mockResolvedValueOnce({ rowCount: 1, rows: [insertedRsvpRow()] }) // INSERT

      const res = await createPublicRsvpHandler(
        makeContext({
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.10' },
          body: validBody,
        }),
      )
      const body = (await res.json()) as Record<string, unknown>

      expect(res.status).toBe(201)
      expect(body.id).toBe('pub-rsvp-1')
      expect(body.eventId).toBe('e1')
      expect(body.name).toBe('Visitante da Silva')
      // E-mail normalizado para minúsculas (como o CHECK do schema exige).
      expect(body.email).toBe('visitante@example.org')
      expect(body.phone).toBeUndefined()
      expect(new Date(body.createdAt as string).toISOString()).toBe('2026-12-06T12:00:00.000Z')
      expect(new Date(body.consentGivenAt as string).toISOString()).toBe('2026-12-06T12:00:00.000Z')
      expect(body.consentVersion).toBe('2026-11-01')

      // A capacidade é checada na transação, com o evento travado (FOR UPDATE).
      const [lockSql, lockParams] = clientQuery.mock.calls[0]
      expect(lockSql).toContain('FOR UPDATE')
      expect(lockParams).toEqual(['token-publico-1'])

      // O consentimento é gravado com a versão vigente do termo.
      const insertParams = clientQuery.mock.calls[3][1] as unknown[]
      expect(insertParams).toContain('2026-11-01')

      // C2.2: o visitante recebe o e-mail de confirmação (depois do commit).
      expect(vi.mocked(sendEmail)).toHaveBeenCalledTimes(1)
      expect(vi.mocked(sendEmail)).toHaveBeenCalledWith(
        expect.objectContaining({ to: 'visitante@example.org' }),
      )
    })

    it('grava o telefone quando informado', async () => {
      clientQuery
        .mockResolvedValueOnce({ rowCount: 1, rows: [lockedEventRow()] })
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ count: '12' }] })
        .mockResolvedValueOnce({ rowCount: 0, rows: [] })
        .mockResolvedValueOnce({
          rowCount: 1,
          rows: [insertedRsvpRow({ phone: '(11) 99999-0000' })],
        })

      const res = await createPublicRsvpHandler(
        makeContext({
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.11' },
          body: { ...validBody, phone: '(11) 99999-0000' },
        }),
      )
      const body = (await res.json()) as { phone?: string }

      expect(res.status).toBe(201)
      expect(body.phone).toBe('(11) 99999-0000')
    })

    it('devolve 400 sem consentimento LGPD', async () => {
      const res = await createPublicRsvpHandler(
        makeContext({
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.12' },
          body: { ...validBody, consent: false },
        }),
      )

      expect(res.status).toBe(400)
      expect(clientQuery).not.toHaveBeenCalled()
    })

    it('devolve 400 com nome curto', async () => {
      const res = await createPublicRsvpHandler(
        makeContext({
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.13' },
          body: { ...validBody, name: 'An' },
        }),
      )

      expect(res.status).toBe(400)
      expect(clientQuery).not.toHaveBeenCalled()
    })

    it('devolve 400 com e-mail inválido', async () => {
      const res = await createPublicRsvpHandler(
        makeContext({
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.14' },
          body: { ...validBody, email: 'sem-arroba' },
        }),
      )

      expect(res.status).toBe(400)
      expect(clientQuery).not.toHaveBeenCalled()
    })

    it('devolve 404 para token desconhecido', async () => {
      clientQuery.mockResolvedValueOnce({ rowCount: 0, rows: [] })

      const res = await createPublicRsvpHandler(
        makeContext({
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.15' },
          params: { publicToken: 'token-inexistente' },
          body: validBody,
        }),
      )
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(404)
      expect(body.code).toBe('event_not_found')
    })

    it('devolve 409 quando o evento está cancelado', async () => {
      clientQuery.mockResolvedValueOnce({
        rowCount: 1,
        rows: [lockedEventRow({ status: 'cancelled' })],
      })

      const res = await createPublicRsvpHandler(
        makeContext({
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.16' },
          body: validBody,
        }),
      )
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(409)
      expect(body.code).toBe('event_cancelled')
      // Aborta antes de contar vagas ou gravar.
      expect(clientQuery).toHaveBeenCalledTimes(1)
    })

    it('devolve 409 quando as vagas esgotaram', async () => {
      clientQuery
        .mockResolvedValueOnce({ rowCount: 1, rows: [lockedEventRow()] })
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ count: '30' }] }) // base + confirmados

      const res = await createPublicRsvpHandler(
        makeContext({
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.17' },
          body: validBody,
        }),
      )
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(409)
      expect(body.code).toBe('event_full')
      expect(clientQuery).toHaveBeenCalledTimes(2)
    })

    it('devolve 409 para e-mail já inscrito no evento', async () => {
      clientQuery
        .mockResolvedValueOnce({ rowCount: 1, rows: [lockedEventRow()] })
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ count: '12' }] })
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'pub-rsvp-1' }] })

      const res = await createPublicRsvpHandler(
        makeContext({
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.18' },
          body: { ...validBody, email: 'OUTRO@Example.org' },
        }),
      )
      const body = (await res.json()) as { code: string }

      expect(res.status).toBe(409)
      expect(body.code).toBe('public_rsvp_duplicate')
      expect(clientQuery).toHaveBeenCalledTimes(3)
    })

    it('devolve 429 após 10 tentativas do mesmo IP na janela', async () => {
      const headers = { 'x-forwarded-for': '203.0.113.20' }

      for (let attempt = 0; attempt < 10; attempt += 1) {
        const res = await createPublicRsvpHandler(
          makeContext({ method: 'POST', headers, body: validBody }),
        )
        expect(res.status).not.toBe(429)
      }
      const callsBeforeBlock = clientQuery.mock.calls.length

      const blocked = await createPublicRsvpHandler(
        makeContext({ method: 'POST', headers, body: validBody }),
      )
      const body = (await blocked.json()) as { code: string }

      expect(blocked.status).toBe(429)
      expect(body.code).toBe('too_many_requests')
      // A tentativa bloqueada não toca o banco.
      expect(clientQuery).toHaveBeenCalledTimes(callsBeforeBlock)
    })

    it('o limite é por IP: outro IP continua podendo se inscrever', async () => {
      const exhausted = { 'x-forwarded-for': '203.0.113.30' }
      for (let attempt = 0; attempt < 11; attempt += 1) {
        await createPublicRsvpHandler(makeContext({ method: 'POST', headers: exhausted, body: validBody }))
      }

      const other = await createPublicRsvpHandler(
        makeContext({
          method: 'POST',
          headers: { 'x-forwarded-for': '203.0.113.31' },
          body: validBody,
        }),
      )

      expect(other.status).not.toBe(429)
    })
  })
})
