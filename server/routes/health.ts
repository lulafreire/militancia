import { parseEnv } from '../lib/env.js'
import { json } from '../lib/http.js'
import type { RouteContext } from '../lib/types.js'

/**
 * `GET /api/health` — verificação de saúde da API.
 *
 * Não faz parte do contrato OpenAPI (é um endpoint operacional). Ele informa se a função
 * está viva, qual versão da API está em uso e se o banco está configurado.
 */
export function healthHandler(context: RouteContext): Response {
  const parsed = parseEnv()
  const timestamp = new Date().toISOString()

  if (!parsed.ok) {
    return json(
      {
        status: 'error',
        service: 'militancia-api',
        apiVersion: API_VERSION,
        issues: parsed.issues,
        timestamp,
        path: context.path,
      },
      503,
    )
  }

  const env = parsed.env
  return json({
    status: 'ok',
    service: 'militancia-api',
    apiVersion: API_VERSION,
    environment: env.NODE_ENV,
    database: env.DATABASE_URL ? 'configured' : 'not_configured',
    timestamp,
    path: context.path,
  })
}

/**
 * Versão da API implementada.
 *
 * O teste `server/routes/contract.test.ts` confere que este valor é igual ao
 * `info.version` do contrato OpenAPI.
 */
export const API_VERSION = '1.1.0'
