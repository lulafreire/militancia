import { randomUUID } from 'node:crypto'

import {
  methodNotAllowedResponse,
  noContent,
  notFoundResponse,
  toErrorResponse,
} from './lib/http.js'
import { validateAccessToken } from './lib/auth.js'
import { logger as defaultLogger } from './lib/logger.js'
import type { Logger } from './lib/logger.js'
import { matchRoute } from './lib/router.js'
import { HttpError } from './lib/types.js'
import type { Route } from './lib/types.js'
import { routes as defaultRoutes } from './routes/index.js'

/** Prefixo público da API, no mesmo domínio do front (ver ADR 0004). */
export const API_PREFIX = '/api'

/**
 * Parâmetro de query em que a Vercel pode repassar o caminho original quando o rewrite
 * (`/api/:path*` -> `/api`) substitui o pathname.
 */
export const PATH_QUERY_PARAM = 'path'

export interface ApiAppOptions {
  /** Rotas servidas pela aplicação. Por padrão, a tabela do contrato OpenAPI. */
  routes?: readonly Route[]
  /** Logger estruturado. Por padrão, o logger do processo. */
  logger?: Logger
}

/** Normaliza um caminho: barra inicial, sem barras duplicadas e sem barra final. */
export function normalizeApiPath(rawPath: string): string {
  const withLeadingSlash = rawPath.startsWith('/') ? rawPath : `/${rawPath}`
  const collapsed = withLeadingSlash.replace(/\/{2,}/g, '/')
  if (collapsed.length > 1 && collapsed.endsWith('/')) return collapsed.slice(0, -1)
  return collapsed
}

/**
 * Descobre o caminho da API a partir da URL da requisição.
 *
 * A Vercel reescreve `/api/*` para a função única (`api/index.ts`). A resolução precisa
 * funcionar nos dois formatos possíveis na borda:
 *
 * - o pathname original é preservado (`/api/members` -> `/members`);
 * - o pathname é substituído e o caminho original vem no query string (`?path=members`).
 *
 * Em produção a plataforma faz **as duas coisas** (verificado em deploy de preview): o
 * pathname é preservado *e* o parâmetro `path` do rewrite é repassado na query string,
 * sobrescrevendo qualquer `path` enviado pelo cliente. A query string tem prioridade porque
 * é ela que a plataforma preenche; o pathname é o fallback.
 *
 * **Atenção:** o nome `path` fica reservado pela plataforma. Nenhum parâmetro do contrato
 * usa esse nome, mas um handler que leia `context.url.searchParams` deve ignorá-lo.
 */
export function resolveApiPath(url: URL): string {
  const fromQuery = url.searchParams.get(PATH_QUERY_PARAM)
  if (fromQuery !== null && fromQuery !== '') {
    return normalizeApiPath(fromQuery)
  }

  const { pathname } = url
  const withoutPrefix =
    pathname === API_PREFIX || pathname.startsWith(`${API_PREFIX}/`)
      ? pathname.slice(API_PREFIX.length)
      : pathname
  return normalizeApiPath(withoutPrefix)
}

/** Lê o corpo JSON da requisição (quando o `Content-Type` permite). */
async function readJsonBody(request: Request): Promise<unknown> {
  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().includes('application/json')) return undefined

  const raw = await request.text()
  if (raw.trim() === '') return undefined

  try {
    return JSON.parse(raw) as unknown
  } catch {
    throw new HttpError(400, 'Corpo da requisição não é um JSON válido.', 'invalid_json')
  }
}

/**
 * Cria o handler HTTP da API.
 *
 * O handler é agnóstico de plataforma (entrada e saída são `Request`/`Response` da Web
 * Platform), o que permite testá-lo sem subir a Vercel.
 */
export function createApiHandler(
  options: ApiAppOptions = {},
): (request: Request) => Promise<Response> {
  const routes = options.routes ?? defaultRoutes
  const log = options.logger ?? defaultLogger

  return async function handleRequest(request: Request): Promise<Response> {
    const startedAt = Date.now()
    const url = new URL(request.url)
    const path = resolveApiPath(url)
    // C4.1 — correlação: na Vercel usa o id da plataforma; fora dela (dev/testes)
    // gera um UUID. O mesmo id vai na resposta (`x-request-id`) e nos logs.
    const requestId = request.headers.get('x-vercel-id') ?? randomUUID()
    // C4.1 — contexto de quem chama, best-effort: sem `SESSION_SECRET` (ou com
    // token inválido) o log segue sem `memberId` — nunca falha a requisição.
    let memberId: string | undefined
    try {
      const authHeader = request.headers.get('authorization') ?? ''
      if (authHeader.startsWith('Bearer ')) {
        memberId = validateAccessToken(authHeader.slice(7)) ?? undefined
      }
    } catch {
      memberId = undefined
    }

    let response: Response

    try {
      const match = matchRoute(routes, request.method, path)

      if (match.kind === 'not-found') {
        response = notFoundResponse(path)
      } else if (match.kind === 'method-not-allowed') {
        // Preflight: a API é same-origin, mas responder OPTIONS deixa o contrato pronto
        // para um proxy de desenvolvimento em outra porta.
        response =
          request.method === 'OPTIONS'
            ? noContent({ Allow: match.allowed.join(', ') })
            : methodNotAllowedResponse(match.allowed)
      } else {
        const body = await readJsonBody(request)
        response = await match.route.handler({
          request,
          url,
          path,
          params: match.params,
          body,
        })
      }
    } catch (error) {
      log.error('api.request.failed', {
        requestId,
        method: request.method,
        path,
        error: error instanceof Error ? error.message : String(error),
      })
      response = toErrorResponse(error)
    }

    // O mesmo id de correlação volta para o cliente — suporte encontra a linha
    // exata do log pelo header da resposta.
    response.headers.set('x-request-id', requestId)

    log.info('api.request', {
      requestId,
      method: request.method,
      path,
      status: response.status,
      durationMs: Date.now() - startedAt,
      ...(memberId ? { memberId } : {}),
    })
    return response
  }
}
