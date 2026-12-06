import { notImplementedResponse } from '../lib/http.js'
import type { RouteHandler } from '../lib/types.js'

/**
 * Marcador de operação ainda não implementada.
 *
 * Cada rota pendente responde `501` com o `operationId` do contrato, o que mantém o
 * comportamento previsível (e testável) enquanto as sprints B2–B6 entram uma a uma.
 *
 * O comentário de cada rota registra a sprint prevista no `PENDENCIAS.md`.
 */

/**
 * Identifica as rotas que ainda não foram implementadas.
 *
 * O handler pendente recebe a marca `pendingOperation`, o que permite que os testes
 * encontrem uma operação pendente **em qualquer momento** — em vez de fixar o
 * endereço de uma rota que deixa de estar pendente a cada sprint entregue.
 */
export const pendingOperation = Symbol('militancia.pendingOperation')

export function pending(operationId: string): RouteHandler {
  const handler: RouteHandler = () => notImplementedResponse(operationId)
  Object.defineProperty(handler, pendingOperation, { value: true })
  return handler
}

/** Indica se um handler é o de uma operação ainda não implementada. */
export function isPendingHandler(handler: RouteHandler): boolean {
  return (handler as RouteHandler & { [pendingOperation]?: boolean })[pendingOperation] === true
}
