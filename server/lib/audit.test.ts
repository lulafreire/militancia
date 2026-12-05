// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { auditInputFrom, clientIp, listAuditEntries, recordAudit } from './audit.js'
import { query } from './db.js'
import type { RouteContext } from './types.js'

vi.mock('./env.js', () => ({
  parseEnv: vi.fn(() => ({ ok: true, env: { NODE_ENV: 'test', LOG_LEVEL: 'error' } })),
  getEnv: vi.fn(() => ({
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    DATABASE_URL: 'postgresql://u:p@host/db?sslmode=verify-full',
    SESSION_SECRET: 'teste-de-sessao-com-mais-de-32-caracteres',
  })),
}))

vi.mock('./db.js', () => ({
  query: vi.fn(),
  getPool: vi.fn(() => null),
  withTransaction: vi.fn(),
}))

function makeContext(headers: Record<string, string> = {}): RouteContext {
  const url = new URL('http://localhost/api/admin/audit')
  const request = new Request(url.toString(), { method: 'GET', headers })
  return { request, url, path: '/admin/audit', params: {}, body: undefined }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(query).mockResolvedValue([])
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('trilha de auditoria (sprint B6)', () => {
  describe('recordAudit', () => {
    it('grava a entrada com o snapshot do autor', async () => {
      await recordAudit({
        actorId: 'admin-1',
        actorName: 'Admin Fulano',
        action: 'member.role.update',
        targetType: 'member',
        targetId: 'member-1',
        details: 'militante → admin',
      })

      const call = vi.mocked(query).mock.calls[0]
      expect(call[0]).toContain('INSERT INTO audit_log')
      expect(call[0]).toContain('actor_id_snapshot')
      expect(call[1]).toEqual([
        expect.any(String),
        'admin-1',
        'admin-1',
        'Admin Fulano',
        'member.role.update',
        'member',
        'member-1',
        'militante → admin',
        null,
        null,
        null,
      ])
    })

    it('usa a conexão do chamador quando há transação', async () => {
      const client = { query: vi.fn(async () => ({ rows: [] })) }

      await recordAudit(
        {
          actorId: 'admin-1',
          actorName: 'Admin Fulano',
          action: 'post.remove',
          targetType: 'post',
          targetId: 'post-1',
        },
        client,
      )

      expect(client.query).toHaveBeenCalledTimes(1)
      expect(vi.mocked(query)).not.toHaveBeenCalled()
    })
  })

  describe('auditInputFrom', () => {
    it('preenche o autor e o contexto da requisição', () => {
      const input = auditInputFrom(
        makeContext({
          'user-agent': 'Mozilla/5.0',
          'x-vercel-id': 'req-123',
          'x-forwarded-for': '203.0.113.10, 10.0.0.1',
        }),
        { id: 'admin-1', name: 'Admin Fulano' },
        { action: 'report.resolved', targetType: 'report', targetId: 'report-1' },
      )

      expect(input).toEqual({
        actorId: 'admin-1',
        actorName: 'Admin Fulano',
        action: 'report.resolved',
        targetType: 'report',
        targetId: 'report-1',
        ip: '203.0.113.10',
        userAgent: 'Mozilla/5.0',
        requestId: 'req-123',
      })
    })
  })

  describe('clientIp', () => {
    it('usa a primeira entrada do x-forwarded-for', () => {
      expect(clientIp(makeContext({ 'x-forwarded-for': '203.0.113.10, 10.0.0.1' }))).toBe(
        '203.0.113.10',
      )
    })

    it('usa o x-real-ip como alternativa', () => {
      expect(clientIp(makeContext({ 'x-real-ip': '198.51.100.7' }))).toBe('198.51.100.7')
    })

    it('devolve undefined sem cabeçalho de IP', () => {
      expect(clientIp(makeContext())).toBeUndefined()
    })
  })

  describe('listAuditEntries', () => {
    it('devolve as entradas mais recentes primeiro', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        {
          id: 'audit-1',
          actor_id_snapshot: 'admin-1',
          actor_name: 'Admin Fulano',
          action: 'member.role.update',
          target_type: 'member',
          target_id: 'member-1',
          details: 'militante → admin',
          created_at: new Date('2026-12-01T12:00:00.000Z'),
        },
      ])

      const entries = await listAuditEntries()

      const call = vi.mocked(query).mock.calls[0]
      expect(call[0]).toContain('ORDER BY created_at DESC')
      expect(entries[0]).toEqual({
        id: 'audit-1',
        actorId: 'admin-1',
        actorName: 'Admin Fulano',
        action: 'member.role.update',
        targetType: 'member',
        targetId: 'member-1',
        createdAt: '2026-12-01T12:00:00.000Z',
        details: 'militante → admin',
      })
    })

    it('omite o detalhe quando é nulo', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        {
          id: 'audit-2',
          actor_id_snapshot: 'admin-1',
          actor_name: 'Admin Fulano',
          action: 'post.remove',
          target_type: 'post',
          target_id: 'post-1',
          details: null,
          created_at: new Date('2026-12-01T12:00:00.000Z'),
        },
      ])

      const entries = await listAuditEntries()

      expect(entries[0]).not.toHaveProperty('details')
    })
  })
})
