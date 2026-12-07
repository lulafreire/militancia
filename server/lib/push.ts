// web-push@4 é ESM com named exports (sem `default`).
import * as webpush from 'web-push'
import { getEnv } from './env.js'
import { logger } from './logger.js'
import { query } from './db.js'

/**
 * Envio de Web Push (sprint C3) — assinatura VAPID e entrega ao push service.
 *
 * O par de chaves vem do ambiente (`VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`, geradas com
 * `npx web-push generate-vapid-keys`); a pública é a mesma configurada no front
 * (`VITE_VAPID_PUBLIC_KEY`), que o navegador usa para assinar o `PushManager`.
 *
 * Regras:
 * - **Opt-in**: só recebe quem tem preferência `push_enabled = true` (JOIN com
 *   `notification_preferences` — sem linha, sem push).
 * - **Nunca quebra a operação principal**: qualquer falha é logada e ignorada — o
 *   comentário/RSVP que disparou o envio já foi gravado.
 * - **Higiene**: endpoint que responde `404`/`410` (navegador desinstalou, assinatura
 *   expirada) é removido da fila.
 */

/** Payload esperado pelo service worker (`src/sw.ts` — evento `push`). */
export interface PushPayload {
  title: string
  body: string
  /** Rota aberta ao tocar na notificação (padrão do SW: `/feed`). */
  url?: string
  /** Agrupa/substitui notificações anteriores no sistema operacional. */
  tag?: string
}

interface SubscriptionRow {
  id: string
  endpoint: string
  p256dh: string | null
  auth: string | null
}

/** Teto por tentativa de envio — a resposta HTTP não pode esperar além disso. */
const SEND_TIMEOUT_MS = 5_000

/** Assunto VAPID padrão (a política dos push services pede um contato `mailto:`). */
const DEFAULT_SUBJECT = 'mailto:contato@lulafreire.com.br'

/** Configura as credenciais VAPID; `false` quando o par não está no ambiente.
 *
 * Sem cache de estado: `setVapidDetails` é apenas atribuição e o ambiente pode
 * mudar entre chamadas (testes, rotação de chaves).
 */
function garantirVapid(): boolean {
  const env = getEnv()
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return false
  webpush.setVapidDetails(env.VAPID_SUBJECT ?? DEFAULT_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY)
  return true
}

/** Erro do `web-push` com status HTTP da resposta do push service. */
function statusCodeDoErro(error: unknown): number | undefined {
  if (error && typeof error === 'object' && 'statusCode' in error) {
    const status = (error as { statusCode?: unknown }).statusCode
    if (typeof status === 'number') return status
  }
  return undefined
}

/**
 * Envia a notificação para todas as assinaturas ativas do membro.
 *
 * Nunca lança: falhas são logadas (com o membro no contexto) e o fluxo chamador
 * segue — a ação que originou o push já foi persistida.
 */
export async function sendPushToMember(memberId: string, payload: PushPayload): Promise<void> {
  try {
    if (!garantirVapid()) {
      logger.warn('push ignorado: credenciais VAPID ausentes', { memberId, tag: payload.tag })
      return
    }

    const assinaturas = await query<SubscriptionRow>(
      `SELECT s.id, s.endpoint, s.p256dh, s.auth
         FROM push_subscriptions s
         JOIN notification_preferences p ON p.member_id = s.member_id
        WHERE s.member_id = $1
          AND p.push_enabled = true`,
      [memberId],
    )

    const corpo = JSON.stringify(payload)
    for (const assinatura of assinaturas) {
      if (!assinatura.p256dh || !assinatura.auth) continue
      try {
        await webpush.sendNotification(
          { endpoint: assinatura.endpoint, keys: { p256dh: assinatura.p256dh, auth: assinatura.auth } },
          corpo,
          { timeout: SEND_TIMEOUT_MS },
        )
      } catch (error) {
        const status = statusCodeDoErro(error)
        if (status === 404 || status === 410) {
          // Assinatura morta (navegador trocou/expirou o endpoint): remove para não
          // acumular entregas falsas.
          await query(`DELETE FROM push_subscriptions WHERE id = $1`, [assinatura.id])
          logger.info('push: assinatura morta removida', { memberId, status })
          continue
        }
        logger.warn('push: falha ao entregar', { memberId, status, tag: payload.tag })
      }
    }
  } catch (error) {
    logger.error('push: erro inesperado no envio', {
      memberId,
      tag: payload.tag,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
