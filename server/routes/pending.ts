import { notImplementedResponse } from '../lib/http'
import type { RouteHandler } from '../lib/types'

/**
 * Marcador de operação ainda não implementada.
 *
 * Cada rota pendente responde `501` com o `operationId` do contrato, o que mantém o
 * comportamento previsível (e testável) enquanto as sprints B2–B6 entram uma a uma.
 *
 * O comentário de cada rota registra a sprint prevista no `PENDENCIAS.md`.
 */
export function pending(operationId: string): RouteHandler {
  return () => notImplementedResponse(operationId)
}
