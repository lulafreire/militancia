export type Migration = {
  /** Versão (prefixo do nome do arquivo, sem a extensão). Ex.: `001_init`. */
  version: string
  /** Nome do arquivo. */
  file: string
  /** Conteúdo SQL. */
  sql: string
  /** SHA-256 do conteúdo (hexadecimal). */
  checksum: string
}

export type Drift = {
  version: string
  expected: string
  found: string
}

/** Lê as migrações do disco, em ordem lexicográfica (a ordem é a do nome). */
export function readMigrations(directory?: string): Migration[]

/**
 * Decide o que fazer com cada migração.
 *
 * Com `force`, a migração com drift é reaplicada e o checksum é atualizado.
 */
export function planMigrations(
  migrations: Migration[],
  applied: Map<string, string | null>,
  options?: { force?: boolean },
): { pending: Migration[]; drift: Drift[] }
