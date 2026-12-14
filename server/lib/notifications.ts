import { generateToken } from './auth.js'
import { query } from './db.js'
import { logger } from './logger.js'

/**
 * F5 — geração de notificações persistentes da plataforma.
 *
 * A notificação é **gravada** na tabela `notifications` (a área de notificações
 * do app lista e marca leitura). O **push** é delivery complementar — quem
 * decide se dispara é o chamador (ex.: o comentário já dispara push próprio).
 *
 * Regras:
 * - **Nunca quebra a operação principal**: qualquer falha é logada e ignorada —
 *   a ação que originou a notificação já foi gravada.
 * - Tipos: `comentario`, `curtida`, `evento_interesse`, `evento_proximidade`,
 *   `chat`, `interacao` (CHECK da migration 005).
 * - `payload` carrega os dados de exibição (nomes, trechos) e o `url` de
 *   destino (o front navega ao clicar).
 */

export type NotificationType =
  | 'comentario'
  | 'curtida'
  | 'evento_interesse'
  | 'evento_proximidade'
  | 'chat'
  | 'interacao'

export interface NotifyInput {
  memberId: string
  type: NotificationType
  payload: Record<string, unknown>
  url: string
}

export async function notify(memberId: string, input: Omit<NotifyInput, 'memberId'>): Promise<void> {
  try {
    await query(
      `INSERT INTO notifications (id, member_id, type, payload, url)
       VALUES ($1, $2, $3, $4::jsonb, $5)`,
      [generateToken(), memberId, input.type, JSON.stringify(input.payload), input.url],
    )
  } catch (error) {
    logger.error('notifications: falha ao gravar', {
      memberId,
      type: input.type,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
