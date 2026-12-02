// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import type { Pool, PoolClient } from 'pg'
import { checkDatabase, createPool, HEALTH_CHECK_TIMEOUT_MS, normalizeDatabaseUrl, query, withTransaction } from './db.js'

/** Pool falso: só o que a camada de banco usa. */
function fakePool(queryImpl: () => Promise<unknown>): Pool {
  return { query: vi.fn(queryImpl) } as unknown as Pool
}

/** Cliente falso para as transações. */
function fakeClient(overrides: Partial<Record<string, unknown>> = {}): PoolClient {
  return {
    query: vi.fn(async () => ({ rows: [], rowCount: 0 })),
    release: vi.fn(),
    ...overrides,
  } as unknown as PoolClient
}

describe('camada de banco', () => {
  describe('normalizeDatabaseUrl', () => {
    it('escreve sslmode=verify-full explicitamente', () => {
      const url = 'postgresql://u:p@host/db?sslmode=require&channel_binding=require'
      expect(normalizeDatabaseUrl(url)).toBe(
        'postgresql://u:p@host/db?sslmode=verify-full&channel_binding=require',
      )
    })

    it('mantém a URL quando não há sslmode=require', () => {
      const url = 'postgresql://u:p@host/db?sslmode=verify-full'
      expect(normalizeDatabaseUrl(url)).toBe(url)
    })

    it('não mexe em parâmetros parecidos', () => {
      const url = 'postgresql://u:p@host/db?other=require'
      expect(normalizeDatabaseUrl(url)).toBe(url)
    })
  })

  describe('createPool', () => {
    it('usa a configuração adequada para funções serverless', () => {
      const pool = createPool('postgresql://u:p@host/db?sslmode=require')
      const options = pool.options as unknown as Record<string, unknown>

      expect(options.max).toBe(2)
      expect(options.connectionTimeoutMillis).toBe(10_000)
      expect(options.statement_timeout).toBe(10_000)
      expect(options.application_name).toBe('militancia-api')
      expect(String(options.connectionString)).toContain('sslmode=verify-full')
    })

    it('aceita sobrescritas', () => {
      const pool = createPool('postgresql://u:p@host/db', { max: 5, applicationName: 'teste' })
      const options = pool.options as unknown as Record<string, unknown>
      expect(options.max).toBe(5)
      expect(options.application_name).toBe('teste')
    })
  })

  describe('checkDatabase', () => {
    it('reporta ok quando o banco responde', async () => {
      const pool = fakePool(async () => ({ rows: [{ '?column?': 1 }] }))
      const health = await checkDatabase(pool)
      expect(health.ok).toBe(true)
      expect(health.latencyMs).toBeGreaterThanOrEqual(0)
    })

    it('reporta o erro quando a consulta falha', async () => {
      const pool = fakePool(async () => {
        throw new Error('conexão recusada')
      })
      const health = await checkDatabase(pool)
      expect(health.ok).toBe(false)
      expect(health.error).toContain('conexão recusada')
    })

    it('reporta erro quando não há pool configurado', async () => {
      const health = await checkDatabase(null)
      expect(health.ok).toBe(false)
      expect(health.error).toContain('DATABASE_URL')
    })

    it('respeita o tempo limite', async () => {
      const pool = fakePool(() => new Promise(() => {}))
      const health = await checkDatabase(pool, 20)
      expect(health.ok).toBe(false)
      expect(health.error).toContain('timeout')
    })

    it('não desiste antes de o pool desistir', () => {
      const options = createPool('postgresql://u:p@host/db').options as unknown as Record<
        string,
        unknown
      >
      expect(HEALTH_CHECK_TIMEOUT_MS).toBeGreaterThanOrEqual(
        Number(options.connectionTimeoutMillis),
      )
    })
  })

  describe('withTransaction', () => {
    it('abre e confirma a transação', async () => {
      const client = fakeClient()
      const pool = fakePool(async () => ({ rows: [] }))
      ;(pool as unknown as { connect: () => Promise<PoolClient> }).connect = async () => client

      const result = await withTransaction(pool, async () => 'ok')

      expect(result).toBe('ok')
      expect(client.query).toHaveBeenCalledWith('begin')
      expect(client.query).toHaveBeenCalledWith('commit')
      expect(client.query).not.toHaveBeenCalledWith('rollback')
      expect(client.release).toHaveBeenCalled()
    })

    it('reverte a transação quando a operação falha', async () => {
      const client = fakeClient()
      const pool = fakePool(async () => ({ rows: [] }))
      ;(pool as unknown as { connect: () => Promise<PoolClient> }).connect = async () => client

      await expect(
        withTransaction(pool, async () => {
          throw new Error('constraint violada')
        }),
      ).rejects.toThrow('constraint violada')

      expect(client.query).toHaveBeenCalledWith('rollback')
      expect(client.query).not.toHaveBeenCalledWith('commit')
      expect(client.release).toHaveBeenCalled()
    })
  })

  describe('query', () => {
    it('falha com mensagem clara quando o banco não está configurado', async () => {
      await expect(query('select 1', [], null)).rejects.toThrow(/DATABASE_URL/)
    })

    it('devolve as linhas da consulta', async () => {
      const pool = fakePool(async () => ({ rows: [{ id: 'm1' }] }))
      const rows = await query<{ id: string }>('select id from members', [], pool)
      expect(rows).toEqual([{ id: 'm1' }])
    })
  })
})
