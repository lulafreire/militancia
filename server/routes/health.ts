import { parseEnv } from '../lib/env.js'
import { json } from '../lib/http.js'
import type { RouteContext } from '../lib/types.js'

/**
 * `GET /api/health` — verificação de saúde da API.
 *
 * Não faz parte do contrato OpenAPI (é um endpoint operacional). Ele informa se a função
 * está viva, qual versão da API está em uso e se o banco está configurado.
 *
 * Também expõe `url` (o caminho como a plataforma o entregou) e `path` (o caminho
 * resolvido pela API): a diferença entre os dois é o que revela se o rewrite
 * `/api/:path*` → `/api` preservou o pathname original.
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
        url: context.url.pathname + context.url.search,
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
    url: context.url.pathname + context.url.search,
  })
}

/**
 * Versão da API implementada.
 *
 * O teste `server/routes/contract.test.ts` confere que este valor é igual ao
 * `info.version` do contrato OpenAPI.
 */
export const API_VERSION = '1.1.0'
