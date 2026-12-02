// Normalização da URI de conexão do Postgres.
//
// Módulo `.mjs` (e não `.ts`) para ser importado tanto pelo código do servidor
// (que é compilado pela Vercel) quanto pelos scripts de linha de comando
// (`scripts/migrate.mjs` e `scripts/seed.ts`), que rodam direto no Node.

/**
 * Normaliza a URI de conexão para o comportamento atual do `pg`.
 *
 * O `pg-connection-string` (v2) trata `sslmode=require` como alias de
 * `verify-full` e emite um aviso de depreciação a cada conexão. Escrever
 * `verify-full` explicitamente mantém **a mesma** verificação de certificado e
 * de nome do host, sem o aviso.
 *
 * @param {string} url URI de conexão.
 * @returns {string}
 */
export function normalizeDatabaseUrl(url) {
  if (!/[?&]sslmode=require(&|$)/.test(url)) return url
  return url.replace(/([?&])sslmode=require(&|$)/, '$1sslmode=verify-full$2')
}
