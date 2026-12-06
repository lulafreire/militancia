// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { bearerToken, requireAdmin, requireOrganizer, MEMBER_ROLES } from './authorization.js'
import { query } from './db.js'
import { createAccessToken } from './auth.js'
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
  const url = new URL('http://localhost/api/admin/summary')
  const request = new Request(url.toString(), { method: 'GET', headers })
  return { request, url, path: '/admin/summary', params: {}, body: undefined }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(query).mockResolvedValue([])
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('autorização por papel (sprint B6)', () => {
  it('expõe os papéis do contrato', () => {
    expect(MEMBER_ROLES).toEqual(['militante', 'coordenador', 'admin'])
  })

  describe('bearerToken', () => {
    it('extrai o token do cabeçalho Bearer', () => {
      expect(bearerToken(makeContext({ authorization: 'Bearer abc123' }))).toBe('abc123')
    })

    it('devolve null sem cabeçalho ou com outro esquema', () => {
      expect(bearerToken(makeContext())).toBeNull()
      expect(bearerToken(makeContext({ authorization: 'Basic abc123' }))).toBeNull()
      expect(bearerToken(makeContext({ authorization: 'Bearer   ' }))).toBeNull()
    })
  })

  describe('requireAdmin', () => {
    it('devolve 401 sem token de acesso', async () => {
      const result = await requireAdmin(makeContext())

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.response.status).toBe(401)
      await expect(result.response.json()).resolves.toMatchObject({
        code: 'missing_access_token',
      })
    })

    it('devolve 401 com token inválido', async () => {
      const result = await requireAdmin(makeContext({ authorization: 'Bearer invalido' }))

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.response.status).toBe(401)
      await expect(result.response.json()).resolves.toMatchObject({
        code: 'invalid_access_token',
      })
    })

    it('devolve 401 quando o membro não está no banco', async () => {
      vi.mocked(query).mockResolvedValueOnce([])

      const result = await requireAdmin(
        makeContext({ authorization: `Bearer ${createAccessToken('m1')}` }),
      )

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.response.status).toBe(401)
      await expect(result.response.json()).resolves.toMatchObject({ code: 'session_not_found' })
    })

    it('devolve 403 para papel insuficiente', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm1', name: 'Ana', role: 'coordenador' }])

      const result = await requireAdmin(
        makeContext({ authorization: `Bearer ${createAccessToken('m1')}` }),
      )

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.response.status).toBe(403)
      await expect(result.response.json()).resolves.toMatchObject({ code: 'forbidden' })
    })

    it('devolve o ator quando o papel é admin', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm1', name: 'Admin Fulano', role: 'admin' }])

      const result = await requireAdmin(
        makeContext({ authorization: `Bearer ${createAccessToken('m1')}` }),
      )

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.actor).toEqual({ id: 'm1', name: 'Admin Fulano', role: 'admin' })
    })

    it('consulta o papel no banco (o token não carrega o papel)', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm1', name: 'Ana', role: 'admin' }])

      await requireAdmin(makeContext({ authorization: `Bearer ${createAccessToken('m1')}` }))

      const call = vi.mocked(query).mock.calls[0]
      expect(call[0]).toContain('FROM members')
      expect(call[1]).toEqual(['m1'])
    })

    it('ignora membros removidos (deleted_at)', async () => {
      await requireAdmin(makeContext({ authorization: `Bearer ${createAccessToken('m1')}` }))

      const call = vi.mocked(query).mock.calls[0]
      expect(call[0]).toContain('deleted_at IS NULL')
    })
  })

  describe('requireOrganizer', () => {
    it('devolve 401 sem token de acesso', async () => {
      const result = await requireOrganizer(makeContext())

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.response.status).toBe(401)
      await expect(result.response.json()).resolves.toMatchObject({
        code: 'missing_access_token',
      })
    })

    it('aceita o admin', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm1', name: 'Ana', role: 'admin' }])

      const result = await requireOrganizer(
        makeContext({ authorization: `Bearer ${createAccessToken('m1')}` }),
      )

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.actor.role).toBe('admin')
    })

    it('aceita o coordenador (organização)', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm2', name: 'Bruno', role: 'coordenador' }])

      const result = await requireOrganizer(
        makeContext({ authorization: `Bearer ${createAccessToken('m2')}` }),
      )

      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.actor.role).toBe('coordenador')
    })

    it('devolve 403 para o militante comum', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm3', name: 'Carla', role: 'militante' }])

      const result = await requireOrganizer(
        makeContext({ authorization: `Bearer ${createAccessToken('m3')}` }),
      )

      expect(result.ok).toBe(false)
      if (result.ok) return
      expect(result.response.status).toBe(403)
      await expect(result.response.json()).resolves.toMatchObject({ code: 'forbidden' })
    })
  })
})
