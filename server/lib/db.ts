import { Pool, type PoolClient, type PoolConfig, type QueryResult, type QueryResultRow } from 'pg'
import { normalizeDatabaseUrl } from './database-url.mjs'
import { getEnv } from './env.js'
import { logger } from './logger.js'

export { normalizeDatabaseUrl }

/**
 * Camada de acesso ao Postgres.
 *
 * O backend roda em funções serverless: cada invocação é um processo
 * independente e o *pool* é recriado a cada invocação fria. Por isso o pool é
 * pequeno (no máximo 2 conexões) e o tempo de espera por conexão é curto — um
 * banco travado deve falhar rápido, com uma mensagem clara, em vez de estourar
 * o limite de execução da função.
 *
 * O endpoint do Neon usado em produção é o **pooler** (PgBouncer em modo
 * transação). O runner de migrações (`npm run db:migrate`) prefere a conexão
 * direta, porque migração e *seed* exigem sessão contínua.
 */

/** Resultado da verificação de saúde do banco. */
export interface DatabaseHealth {
  /** `true` quando o banco respondeu à consulta de verificação. */
  ok: boolean
  /** Latência da consulta de verificação, em milissegundos. */
  latencyMs?: number
  /** Mensagem do erro (sem credenciais) quando `ok` é `false`. */
  error?: string
}

/** Opções de criação do pool (usadas nos testes para dialetos falsos). */
export interface PoolOptions {
  /** Número máximo de conexões abertas. */
  max?: number
  /** Tempo máximo de espera por uma conexão livre no pool (ms). */
  connectionTimeoutMillis?: number
  /** Tempo máximo de espera por uma conexão nova (ms). */
  idleTimeoutMillis?: number
  /** Limite de tempo de cada instrução SQL (ms). */
  statementTimeoutMillis?: number
  /** Nome da aplicação, enviado ao servidor (aparece no `pg_stat_activity`). */
  applicationName?: string
}

const DEFAULTS = {
  max: 2,
  connectionTimeoutMillis: 10_000,
  idleTimeoutMillis: 30_000,
  statementTimeoutMillis: 10_000,
  applicationName: 'militancia-api',
} as const

/**
 * Tempo limite do *readiness probe* (`GET /api/health`).
 *
 * Igual ao `connectionTimeoutMillis` do pool: o probe espera o mesmo tempo que o
 * próprio pool para desistir de uma conexão. Com 3 s, a **primeira** requisição de
 * uma instância nova (cold start) dava falso negativo — o handshake TLS e a
 * ativação do *pooler* do Neon levavam mais que isso, e a resposta era `503`
 * "timeout" mesmo com o banco saudável. Instâncias já quentes respondem em
 * milissegundos (3–4 ms medidos em produção).
 */
export const HEALTH_CHECK_TIMEOUT_MS = DEFAULTS.connectionTimeoutMillis

/** Cria um pool de conexões com a configuração adequada para serverless. */
export function createPool(connectionString: string, options: PoolOptions = {}): Pool {
  const config: PoolConfig = {
    connectionString: normalizeDatabaseUrl(connectionString),
    max: options.max ?? DEFAULTS.max,
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? DEFAULTS.connectionTimeoutMillis,
    idleTimeoutMillis: options.idleTimeoutMillis ?? DEFAULTS.idleTimeoutMillis,
    statement_timeout: options.statementTimeoutMillis ?? DEFAULTS.statementTimeoutMillis,
    application_name: options.applicationName ?? DEFAULTS.applicationName,
  }
  return new Pool(config)
}

let pool: Pool | null = null

/**
 * Devolve o pool do processo, criando-o na primeira chamada.
 *
 * Devolve `null` quando `DATABASE_URL` não está configurada: assim os testes
 * e o ambiente local conseguem importar o módulo sem banco.
 */
export function getPool(): Pool | null {
  if (pool) return pool
  const env = getEnv()
  if (!env.DATABASE_URL) return null
  pool = createPool(env.DATABASE_URL)
  return pool
}

/** Encerra o pool do processo (usado pelos scripts e no encerramento). */
export async function closePool(): Promise<void> {
  if (!pool) return
  const current = pool
  pool = null
  await current.end()
}

/**
 * Verifica se o banco está acessível.
 *
 * A consulta é um `SELECT 1` com limite de tempo: serve tanto para o
 * `/api/health` quanto para o runner de migrações (que aborta antes de tocar
 * o schema se o banco não responder).
 *
 * O limite padrão é `HEALTH_CHECK_TIMEOUT_MS` (10 s) — o mesmo do pool: o probe
 * não desiste antes de o pool desistir. Um banco realmente fora do ar leva 10 s
 * para ser reportado como indisponível; um banco lento mas vivo é reportado como
 * indisponível só se passar do limite.
 */
export async function checkDatabase(
  target: Pool | null = getPool(),
  timeoutMs: number = HEALTH_CHECK_TIMEOUT_MS,
): Promise<DatabaseHealth> {
  if (!target) {
    return { ok: false, error: 'DATABASE_URL não configurada' }
  }

  const startedAt = Date.now()
  try {
    await withTimeout(target.query('select 1'), timeoutMs)
    return { ok: true, latencyMs: Date.now() - startedAt }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logger.warn('health check do banco falhou', { error: message })
    return { ok: false, latencyMs: Date.now() - startedAt, error: message }
  }
}

/**
 * Limita o tempo de espera de uma promessa.
 *
 * A consulta que fica pendente não é cancelada (o Postgres não tem cancelamento
 * por `AbortSignal` no `pg`), mas o pool devolve a conexão assim que ela termina.
 */
function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`timeout de ${timeoutMs}ms excedido`)),
      timeoutMs,
    )
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/**
 * Executa uma função dentro de uma transação.
 *
 * Usado pelas operações que precisam de atomicidade (RSVP sem *overbooking*,
 * rotação de *refresh token* com detecção de reuso). A transação é revertida
 * em caso de erro, inclusive quando o erro vem de uma constraint.
 */
export async function withTransaction<T>(
  target: Pool,
  callback: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await target.connect()
  try {
    await client.query('begin')
    const result = await callback(client)
    await client.query('commit')
    return result
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    client.release()
  }
}

/** Executa uma consulta parametrizada devolvendo as linhas. */
export async function query<T extends QueryResultRow>(
  text: string,
  values: unknown[] = [],
  target: Pool | null = getPool(),
): Promise<T[]> {
  if (!target) {
    throw new Error('DATABASE_URL não configurada: nenhuma consulta pode ser executada.')
  }
  const result: QueryResult<T> = await target.query<T>(text, values)
  return result.rows
}
