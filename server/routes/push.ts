import { parseEnv } from '../lib/env.js'
import { json, noContent, validationErrorResponse } from '../lib/http.js'
import { generateToken, validateAccessToken } from '../lib/auth.js'
import type { RouteContext } from '../lib/types.js'
import { getPool, query } from '../lib/db.js'

/**
 * Rotas de Web Push (sprint C3) — registro e remoção da assinatura do navegador.
 *
 * O front assina o `PushManager` com a chave pública VAPID (`VITE_VAPID_PUBLIC_KEY`)
 * e manda o resultado para cá; o servidor guarda em `push_subscriptions` (o
 * `endpoint` é UNIQUE — um navegador é uma assinatura). O **envio** assinado das
 * notificações é feito por `server/lib/push.ts` no gatilho de cada evento.
 */

/** Chaves do PushManager devolvidas pelo navegador (`keys.p256dh`/`keys.auth`). */
interface PushKeys {
  p256dh?: unknown
  auth?: unknown
}

/** Identifica o membro logado a partir do token de acesso. */
async function currentMemberId(context: RouteContext): Promise<string | null> {
  const authHeader = context.request.headers.get('authorization') ?? ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!bearer) return null
  return validateAccessToken(bearer)
}

/** Resposta de erro padronizada quando o membro não está autenticado. */
function unauthorized(message: string, code: string): Response {
  return json({ message, code }, 401)
}

/** Erro 503 padronizado (banco não configurado). */
function databaseUnavailable(): Response {
  return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
}

/**
 * Valida as chaves do PushManager quando presentes.
 *
 * O contrato as trata como opcionais (`keys?: Record<string, string>`), mas o
 * envio real precisa de `p256dh` e `auth` — valores de outro tipo são rejeitados
 * para não gravar lixo que falharia só no envio.
 */
function readPushKeys(value: unknown): { p256dh: string | null; auth: string | null } | null {
  if (value === undefined || value === null) return { p256dh: null, auth: null }
  if (typeof value !== 'object') return null
  const keys = value as PushKeys
  const p256dh = keys.p256dh
  const auth = keys.auth
  if (p256dh !== undefined && typeof p256dh !== 'string') return null
  if (auth !== undefined && typeof auth !== 'string') return null
  return { p256dh: p256dh ?? null, auth: auth ?? null }
}

/** `POST /push/subscriptions` — registra (ou atualiza) a assinatura do navegador. */
export async function subscribePushHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  if (!getPool()) return databaseUnavailable()

  const body = context.body
  if (!body || typeof body !== 'object') {
    return validationErrorResponse('Corpo da requisição inválido.')
  }

  const { endpoint, keys } = body as Record<string, unknown>
  if (typeof endpoint !== 'string' || !endpoint.startsWith('https://')) {
    return validationErrorResponse('O endpoint da assinatura deve ser uma URL https.')
  }
  const pushKeys = readPushKeys(keys)
  if (!pushKeys) {
    return validationErrorResponse('As chaves da assinatura devem ter p256dh e auth em texto.')
  }

  await query(
    `INSERT INTO push_subscriptions (id, member_id, endpoint, p256dh, auth, user_agent, last_used_at)
     VALUES ($1, $2, $3, $4, $5, $6, now())
     ON CONFLICT (endpoint) DO UPDATE
        SET member_id = EXCLUDED.member_id,
            p256dh = EXCLUDED.p256dh,
            auth = EXCLUDED.auth,
            user_agent = EXCLUDED.user_agent,
            last_used_at = now()`,
    [
      generateToken(),
      memberId,
      endpoint,
      pushKeys.p256dh,
      pushKeys.auth,
      context.request.headers.get('user-agent'),
    ],
  )

  // O contrato define `201` sem corpo ("Assinatura registrada").
  return new Response(null, { status: 201, headers: { 'Cache-Control': 'no-store' } })
}

/**
 * `DELETE /push/subscriptions` — remove a assinatura do navegador.
 *
 * Idempotente: remover um endpoint que não existe (ou de outro membro) responde
 * `204` do mesmo jeito — o estado desejado já é "não assinado".
 */
export async function unsubscribePushHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return unauthorized('Token de acesso não informado.', 'missing_access_token')
  }

  if (!getPool()) return databaseUnavailable()

  const body = context.body
  if (!body || typeof body !== 'object') {
    return validationErrorResponse('Corpo da requisição inválido.')
  }

  const { endpoint } = body as Record<string, unknown>
  if (typeof endpoint !== 'string' || endpoint.trim().length === 0) {
    return validationErrorResponse('Informe o endpoint da assinatura a remover.')
  }

  await query(`DELETE FROM push_subscriptions WHERE endpoint = $1 AND member_id = $2`, [
    endpoint,
    memberId,
  ])

  return noContent()
}
