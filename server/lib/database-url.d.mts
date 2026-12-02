/**
 * Normaliza a URI de conexão para o comportamento atual do `pg`.
 *
 * O `pg-connection-string` (v2) trata `sslmode=require` como alias de
 * `verify-full` e emite um aviso de depreciação a cada conexão. Escrever
 * `verify-full` explicitamente mantém **a mesma** verificação de certificado e
 * de nome do host, sem o aviso.
 */
export function normalizeDatabaseUrl(url: string): string
