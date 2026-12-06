/**
 * Paginação das listas da API.
 *
 * O contrato OpenAPI define `page` (a partir de 1) e `pageSize` (com teto por
 * operação). O front normaliza esses parâmetros antes de enviar (`normalizePositiveInteger`
 * em `src/features/directory/services/directory.service.ts`), mas o servidor não pode
 * confiar no cliente: valores absurdos viram o padrão em vez de estourar o banco.
 */

/** Parâmetros de paginação já normalizados. */
export interface PaginationParams {
  page: number
  pageSize: number
  /** Deslocamento em linhas para o `LIMIT`/`OFFSET` do SQL. */
  offset: number
}

/** Opções de normalização de uma página. */
export interface PaginationOptions {
  /** Tamanho da página quando o cliente não informa. */
  defaultPageSize: number
  /** Teto do tamanho da página. */
  maxPageSize: number
}

/** Metadados de paginação no formato do contrato (`PaginationMeta`). */
export interface PaginationMeta {
  page: number
  pageSize: number
  total: number
  totalPages: number
}

/** Lê um inteiro positivo da query string; devolve `undefined` se ausente ou inválido. */
function readPositiveInteger(value: string | null): number | undefined {
  if (value === null || value.trim() === '') return undefined
  const parsed = Number(value)
  if (!Number.isInteger(parsed) || parsed <= 0) return undefined
  return parsed
}

/**
 * Normaliza `page` e `pageSize` da query string.
 *
 * Valores ausentes ou inválidos caem no padrão; `pageSize` acima do teto é limitado
 * (e não rejeitado), para que um cliente impreciso ainda receba uma página útil.
 */
export function parsePagination(
  searchParams: URLSearchParams,
  options: PaginationOptions,
): PaginationParams {
  const page = readPositiveInteger(searchParams.get('page')) ?? 1
  const requestedSize = readPositiveInteger(searchParams.get('pageSize')) ?? options.defaultPageSize
  const pageSize = Math.min(requestedSize, options.maxPageSize)
  return { page, pageSize, offset: (page - 1) * pageSize }
}

/**
 * Monta os metadados de paginação.
 *
 * `totalPages` nunca é menor que 1: uma lista vazia tem uma página (a atual), e o front
 * usa esse valor para decidir se há próxima página.
 */
export function buildPaginationMeta(page: number, pageSize: number, total: number): PaginationMeta {
  return {
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  }
}
