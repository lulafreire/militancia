/**
 * Erro HTTP normalizado da camada de rede.
 *
 * Substitui o `AxiosError`/`axios.isAxiosError` por um formato próprio e
 * enxuto, mantendo o shape `error.response.status` / `error.response.data`
 * consumido pelos serviços, pelos hooks e pela UI.
 */

/** Resposta HTTP recebida (presente apenas quando o servidor respondeu). */
export interface HttpErrorResponse {
  status: number
  statusText: string
  data: unknown
  headers: Record<string, string>
}

/** Contexto da requisição que originou o erro. */
export interface HttpErrorConfig {
  method: string
  url: string
}

export interface HttpErrorOptions {
  config?: HttpErrorConfig
  response?: HttpErrorResponse
  /** Código estável do erro (ex.: `ERR_NETWORK`, `ECONNABORTED`). */
  code?: string
  cause?: unknown
}

export class HttpError extends Error {
  /** Marca o erro como vindo da camada HTTP (checagem estrutural, não por `instanceof`). */
  readonly isHttpError = true
  readonly config?: HttpErrorConfig
  readonly response?: HttpErrorResponse
  readonly code?: string

  constructor(message: string, options: HttpErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined)
    this.name = 'HttpError'
    this.config = options.config
    this.response = options.response
    this.code = options.code
  }
}

/** Indica se o erro veio da camada HTTP (com ou sem resposta do servidor). */
export function isHttpError(error: unknown): error is HttpError {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { isHttpError?: unknown }).isHttpError === true
  )
}

/** Erro de cancelamento (o chamador abortou a requisição). */
export function createAbortError(): DOMException {
  return new DOMException('A requisição foi cancelada.', 'AbortError')
}

/** Indica se o erro representa cancelamento (AbortError). */
export function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  )
}
