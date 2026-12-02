// Runner de migrações do Postgres.
//
// Aplica, em ordem, os arquivos `db/migrations/*.sql`, registrando cada versão
// aplicada em `schema_migrations` (com o checksum do arquivo) para que a
// aplicação seja idempotente e o *drift* seja detectável.
//
// Uso:
//   npm run db:migrate              aplica as migrações pendentes
//   npm run db:migrate -- --dry-run lista o que seria aplicado
//   npm run db:migrate -- --status  mostra o estado do banco
//   npm run db:migrate -- --force   reaplica migrações com drift
//
// Conexão:
//   * `DATABASE_URL`        — endpoint com pooling (usado em runtime);
//   * `DATABASE_URL_DIRECT` — endpoint direto (recomendado para migrações:
//     o PgBouncer em modo transação não garante sessão contínua).
// Se `DATABASE_URL_DIRECT` não existir, o runner usa `DATABASE_URL` e avisa.

import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { normalizeDatabaseUrl } from '../server/lib/database-url.mjs'

const { Pool } = pg

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const migrationsDir = join(root, 'db', 'migrations')

/**
 * Uma migração lida do disco.
 *
 * @typedef {object} Migration
 * @property {string} version Versão (prefixo do nome do arquivo, sem a extensão). Ex.: `001_init`.
 * @property {string} file Nome do arquivo.
 * @property {string} sql Conteúdo SQL.
 * @property {string} checksum SHA-256 do conteúdo (hexadecimal).
 */

/**
 * Lê as migrações do disco, em ordem lexicográfica (a ordem é a do nome).
 *
 * @param {string} [directory]
 * @returns {Migration[]}
 */
export function readMigrations(directory = migrationsDir) {
  const files = readdirSync(directory)
    .filter((file) => file.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }))

  return files.map((file) => {
    const sql = readFileSync(join(directory, file), 'utf8')
    return {
      version: file.replace(/\.sql$/, ''),
      file,
      sql,
      checksum: createHash('sha256').update(sql, 'utf8').digest('hex'),
    }
  })
}

/**
 * Decide o que fazer com cada migração.
 *
 * - já aplicada com o mesmo checksum → nada (idempotência);
 * - já aplicada com checksum diferente → *drift* (erro, salvo `--force`);
 * - nova → aplicar.
 *
 * @param {Migration[]} migrations
 * @param {Map<string, string | null>} applied
 * @param {{ force?: boolean }} [options] Com `force`, a migração com drift é
 *   reaplicada (o schema é idempotente) e o checksum é atualizado.
 * @returns {{ pending: Migration[], drift: Array<{ version: string, expected: string, found: string }> }}
 */
export function planMigrations(migrations, applied, options = {}) {
  /** @type {Migration[]} */
  const pending = []
  /** @type {Array<{ version: string, expected: string, found: string }>} */
  const drift = []

  for (const migration of migrations) {
    if (!applied.has(migration.version)) {
      pending.push(migration)
      continue
    }
    const stored = applied.get(migration.version)
    if (stored && stored !== migration.checksum) {
      if (options.force) {
        pending.push(migration)
        continue
      }
      drift.push({ version: migration.version, expected: migration.checksum, found: stored })
    }
  }

  return { pending, drift }
}

/** Lê as migrações já aplicadas no banco. */
async function readApplied(client) {
  const exists = await client.query(
    "select to_regclass('public.schema_migrations') is not null as present",
  )
  if (!exists.rows[0].present) return new Map()

  const result = await client.query('select version, checksum from schema_migrations')
  return new Map(result.rows.map((row) => [row.version, row.checksum]))
}

/** Aplica uma migração dentro de uma transação e registra a versão. */
async function applyMigration(client, migration) {
  await client.query('begin')
  try {
    await client.query(migration.sql)
    await client.query(
      'insert into schema_migrations (version, checksum) values ($1, $2) on conflict (version) do update set checksum = excluded.checksum',
      [migration.version, migration.checksum],
    )
    await client.query('commit')
  } catch (error) {
    await client.query('rollback')
    throw error
  }
}

function parseArgs(argv) {
  return {
    dryRun: argv.includes('--dry-run'),
    status: argv.includes('--status'),
    force: argv.includes('--force'),
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const connectionString = process.env.DATABASE_URL_DIRECT ?? process.env.DATABASE_URL

  if (!connectionString) {
    console.error('DATABASE_URL (ou DATABASE_URL_DIRECT) não configurada.')
    process.exitCode = 1
    return
  }
  if (!process.env.DATABASE_URL_DIRECT) {
    console.warn(
      'AVISO: usando o endpoint com pooling. Defina DATABASE_URL_DIRECT com o endpoint direto do Neon para migrações.',
    )
  }

  const migrations = readMigrations()
  const pool = new Pool({
    connectionString: normalizeDatabaseUrl(connectionString),
    max: 1,
    connectionTimeoutMillis: 15_000,
    application_name: 'militancia-migrate',
  })

  const client = await pool.connect()
  try {
    const applied = await readApplied(client)

    if (args.status) {
      console.log(`schema_migrations: ${applied.size} versão(ões) aplicada(s).`)
      for (const migration of migrations) {
        const status = applied.has(migration.version) ? 'aplicada' : 'pendente'
        console.log(`  ${migration.version.padEnd(20)} ${status}`)
      }
      return
    }

    const { pending, drift } = planMigrations(migrations, applied, { force: args.force })

    if (drift.length > 0) {
      console.error('DRIFT detectado: o conteúdo de migrações já aplicadas mudou.')
      for (const item of drift) {
        console.error(
          `  ${item.version}: checksum esperado ${item.expected}, encontrado ${item.found}`,
        )
      }
      console.error('Crie uma nova migração em vez de editar uma já aplicada.')
      console.error('Use --force para reaplicar a migração com drift (o schema é idempotente).')
      process.exitCode = 1
      return
    }

    if (pending.length === 0) {
      console.log('Nada a fazer: o banco está na última versão.')
      return
    }

    if (args.dryRun) {
      console.log(`${pending.length} migração(ões) pendente(s):`)
      for (const migration of pending) {
        console.log(`  ${migration.version} (${migration.file})`)
      }
      return
    }

    for (const migration of pending) {
      console.log(`aplicando ${migration.version}...`)
      await applyMigration(client, migration)
      console.log(`  ok ${migration.version}`)
    }

    console.log(`${pending.length} migração(ões) aplicada(s).`)
  } finally {
    client.release()
    await pool.end()
  }
}

// Só executa quando chamado diretamente (permite importar em testes).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error('Falha ao aplicar migrações:', error.message)
    process.exitCode = 1
  })
}
