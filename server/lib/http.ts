import { HttpError } from './types.js'

/**
 * Respostas JSON da API.
 *
 * O formato de erro segue o schema `Error` do contrato OpenAPI:
 * `{ message: string, code?: string }`.
 */

const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  // Respostas autenticadas nunca podem ser cacheadas por CDN/navegador.
  'Cache-Control': 'no-store',
}

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...headers },
  })
}

export function noContent(headers: Record<string, string> = {}): Response {
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store', ...headers } })
}

/** Erro no formato do contrato. */
export function errorResponse(status: number, message: string, code?: string): Response {
  return json(code ? { message, code } : { message }, status)
}

/**
 * Converte qualquer erro em resposta JSON.
 *
 * Erros desconhecidos viram `500` sem vazar detalhes internos; o detalhe fica no log.
 */
export function toErrorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return errorResponse(error.status, error.message, error.code)
  }
  return errorResponse(500, 'Erro interno do servidor.', 'internal_error')
}

/** Erro 404 para rotas inexistentes. */
export function notFoundResponse(pathname: string): Response {
  return errorResponse(404, `Rota não encontrada: ${pathname}`, 'not_found')
}

/** Erro 405 quando o caminho existe, mas o método não. */
export function methodNotAllowedResponse(allowed: string[]): Response {
  return new Response(
    JSON.stringify({
      message: `Método não permitido. Use: ${allowed.join(', ')}.`,
      code: 'method_not_allowed',
    }),
    {
      status: 405,
      headers: { ...JSON_HEADERS, Allow: allowed.join(', ') },
    },
  )
}

/**
 * Erro 501 para operações do contrato que ainda não foram implementadas.
 *
 * O `operationId` identifica a operação pendente no checklist do roadmap.
 */
export function notImplementedResponse(operationId: string): Response {
  return errorResponse(
    501,
    `Operação ainda não implementada (${operationId}).`,
    'not_implemented',
  )
}

/** Erro 400 para payloads inválidos. */
export function validationErrorResponse(message: string): Response {
  return errorResponse(400, message, 'validation_error')
}
