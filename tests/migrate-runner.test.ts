// @vitest-environment node
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { planMigrations, readMigrations } from '../scripts/migrate.mjs'

const root = join(fileURLToPath(new URL('..', import.meta.url)))

describe('runner de migrações', () => {
  it('lê as migrações do disco em ordem', () => {
    const migrations = readMigrations()

    expect(migrations.length).toBeGreaterThan(0)
    expect(migrations.map((migration) => migration.version)).toEqual(
      [...migrations.map((migration) => migration.version)].sort((a, b) =>
        a.localeCompare(b, 'pt-BR', { numeric: true }),
      ),
    )
    expect(migrations[0]?.version).toBe('001_init')
  })

  it('calcula o checksum com o SHA-256 do conteúdo', () => {
    const migrations = readMigrations()
    const first = migrations[0]
    const sql = readFileSync(join(root, 'db', 'migrations', '001_init.sql'), 'utf8')

    expect(first?.checksum).toBe(createHash('sha256').update(sql, 'utf8').digest('hex'))
    expect(first?.checksum).toMatch(/^[a-f0-9]{64}$/)
  })

  describe('planMigrations', () => {
    const migrations = readMigrations()

    it('marca como pendente tudo que ainda não foi aplicado', () => {
      const plan = planMigrations(migrations, new Map())
      expect(plan.pending.map((migration) => migration.version)).toEqual(
        migrations.map((migration) => migration.version),
      )
      expect(plan.drift).toHaveLength(0)
    })

    it('ignora as migrações já aplicadas com o mesmo checksum', () => {
      const applied = new Map(
        migrations.map((migration) => [migration.version, migration.checksum]),
      )
      const plan = planMigrations(migrations, applied)
      expect(plan.pending).toHaveLength(0)
      expect(plan.drift).toHaveLength(0)
    })

    it('detecta drift quando o arquivo já aplicado mudou', () => {
      const applied = new Map(
        migrations.map((migration) => [migration.version, migration.checksum]),
      )
      applied.set('001_init', 'checksum-antigo')

      const plan = planMigrations(migrations, applied)

      expect(plan.pending).toHaveLength(0)
      expect(plan.drift).toHaveLength(1)
      expect(plan.drift[0]?.version).toBe('001_init')
      expect(plan.drift[0]?.found).toBe('checksum-antigo')
    })

    it('trata migração aplicada sem checksum como aplicada (sem drift)', () => {
      const applied = new Map(migrations.map((migration) => [migration.version, null]))
      const plan = planMigrations(migrations, applied)
      expect(plan.pending).toHaveLength(0)
      expect(plan.drift).toHaveLength(0)
    })
  })
})
