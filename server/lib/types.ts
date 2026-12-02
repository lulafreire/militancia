/**
 * Tipos da camada HTTP da API.
 *
 * A API é publicada como uma única função serverless (`api/index.ts`) na Vercel, com
 * roteamento interno. Ver `docs/adr/0004-api-no-mesmo-dominio.md`.
 */

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export const HTTP_METHODS: readonly HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

/** Parâmetros de caminho extraídos da URL (`:memberId` -> `{ memberId }`). */
export type RouteParams = Record<string, string>

export interface RouteContext {
  /** Requisição original (API Web padrão). */
  request: Request
  /** URL absoluta da requisição. */
  url: URL
  /** Caminho da API **sem** o prefixo `/api` (ex.: `/members`). */
  path: string
  /** Parâmetros de caminho. */
  params: RouteParams
  /** Corpo já desserializado (JSON) quando o `Content-Type` permite. */
  body: unknown
}

export type RouteHandler = (context: RouteContext) => Response | Promise<Response>

export interface Route {
  method: HttpMethod
  /** Caminho com parâmetros nomeados, no formato do contrato (ex.: `/members/:memberId`). */
  path: string
  handler: RouteHandler
  /** `operationId` do OpenAPI, usado nas mensagens de erro e no checklist de implementação. */
  operationId: string
}

/** Erro com status HTTP e corpo no formato do contrato (`{ message, code? }`). */
export class HttpError extends Error {
  readonly status: number
  readonly code: string | undefined

  constructor(status: number, message: string, code?: string) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.code = code
  }
}
