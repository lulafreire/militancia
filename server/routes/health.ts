import { checkDatabase } from '../lib/db.js'
import { parseEnv } from '../lib/env.js'
import { json } from '../lib/http.js'
import type { RouteContext } from '../lib/types.js'

/**
 * `GET /api/health` — verificação de saúde da API.
 *
 * Não faz parte do contrato OpenAPI (é um endpoint operacional). Ele informa se a função
 * está viva, qual versão da API está em uso e se o banco está acessível.
 *
 * Quando `DATABASE_URL` está configurada, o endpoint consulta o banco (`select 1`) e
 * responde `503` se ele estiver inacessível: é o que torna o endpoint útil como *readiness
 * probe* da API — sem banco, a API não consegue atender nenhuma operação do contrato.
 *
 * Também expõe `url` (o caminho como a plataforma o entregou) e `path` (o caminho
 * resolvido pela API): a diferença entre os dois é o que revela se o rewrite
 * `/api/:path*` → `/api` preservou o pathname original.
 */
export async function healthHandler(context: RouteContext): Promise<Response> {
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
  const database = env.DATABASE_URL
    ? await checkDatabase()
    : { ok: false, error: 'não configurado' }
  const databaseStatus = !env.DATABASE_URL ? 'not_configured' : database.ok ? 'ok' : 'error'

  return json(
    {
      status: databaseStatus === 'error' ? 'error' : 'ok',
      service: 'militancia-api',
      apiVersion: API_VERSION,
      environment: env.NODE_ENV,
      database: databaseStatus,
      ...(database.latencyMs === undefined ? {} : { databaseLatencyMs: database.latencyMs }),
      ...(database.error && databaseStatus === 'error' ? { databaseError: database.error } : {}),
      timestamp,
      path: context.path,
      url: context.url.pathname + context.url.search,
    },
    databaseStatus === 'error' ? 503 : 200,
  )
}

/**
 * Versão da API implementada.
 *
 * O teste `server/routes/contract.test.ts` confere que este valor é igual ao
 * `info.version` do contrato OpenAPI.
 */
export const API_VERSION = '1.1.0'
