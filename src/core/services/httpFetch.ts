import { HttpError, createAbortError } from '@/core/services/httpError'

/**
 * Camada HTTP mínima sobre a API nativa `fetch`.
 *
 * Concentra o que antes era responsabilidade do axios: montagem da URL,
 * serialização de query/body, timeout, credenciais (cookies httpOnly) e
 * normalização de erros. Não há dependência externa — isso mantém o bundle
 * inicial enxuto e o comportamento explícito.
 */

export interface HttpFetchOptions {
  /** Caminho (`/posts`) ou URL absoluta. */
  url: string
  /** Prefixo da API. Ignorado quando `url` já é absoluta. */
  baseUrl?: string
  method: string
  params?: Record<string, unknown>
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
  timeoutMs?: number
  credentials?: RequestCredentials
}

export interface HttpFetchResult {
  status: number
  statusText: string
  headers: Record<string, string>
  data: unknown
}

const DEFAULT_TIMEOUT_MS = 15_000

/** Une `baseUrl` e `url` preservando o caminho da API. */
export function joinUrl(baseUrl: string, url: string): string {
  if (/^https?:\/\//i.test(url)) return url
  const base = baseUrl.replace(/\/+$/, '')
  const path = url.replace(/^\/+/, '')
  return path ? `${base}/${path}` : base
}

/** Serializa a query string ignorando valores nulos/undefined. */
export function serializeParams(params?: Record<string, unknown>): string {
  if (!params) return ''
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item === undefined || item === null) continue
        search.append(`${key}[]`, String(item))
      }
      continue
    }
    search.append(key, String(value))
  }
  return search.toString()
}

/** Converte os headers da resposta em um objeto simples. */
function readHeaders(headers: Headers): Record<string, string> {
  const result: Record<string, string> = {}
  headers.forEach((value, key) => {
    result[key] = value
  })
  return result
}

/**
 * Mensagem de erro da API (`{ message, code }` do contrato), quando o corpo a traz.
 *
 * Em modo API as telas exibem `error.message`: promover a mensagem do servidor
 * mantém a paridade com o mock, que lança `Error('Vagas esgotadas')` — sem isto a
 * UI mostraria o texto genérico "Falha na requisição ..." para todo erro 4xx.
 * O genérico fica como fallback para respostas sem JSON (ex.: página de erro de
 * proxy ou de sobrecarga).
 */
function serverErrorMessage(data: unknown): string | undefined {
  if (data && typeof data === 'object' && 'message' in data) {
    const { message } = data as { message: unknown }
    if (typeof message === 'string' && message.trim().length > 0) return message
  }
  return undefined
}

/** Lê o corpo da resposta como JSON (com fallback para texto puro). */
async function readBody(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return text
  }
}

/** Prepara o body: JSON para objetos, `FormData`/`Blob` passa intacto. */
function prepareBody(body: unknown, headers: Record<string, string>): BodyInit | undefined {
  if (body === undefined || body === null) return undefined
  if (typeof body === 'string' || body instanceof FormData || body instanceof Blob) {
    return body as BodyInit
  }
  headers['Content-Type'] = headers['Content-Type'] ?? 'application/json'
  return JSON.stringify(body)
}

/**
 * Executa uma requisição HTTP e devolve a resposta normalizada.
 * Lança `HttpError` em status de erro, falhas de rede e timeout.
 */
export async function httpFetch(options: HttpFetchOptions): Promise<HttpFetchResult> {
  const config = { method: options.method.toUpperCase(), url: options.url }
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers }
  const payload = prepareBody(options.body, headers)

  const query = serializeParams(options.params)
  const base = options.baseUrl ?? ''
  const fullUrl = joinUrl(base, options.url) + (query ? `?${query}` : '')

  const controller = new AbortController()
  let timedOut = false
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const timer =
    timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true
          controller.abort()
        }, timeoutMs)
      : undefined

  const onExternalAbort = () => controller.abort()
  if (options.signal) {
    if (options.signal.aborted) controller.abort()
    else options.signal.addEventListener('abort', onExternalAbort, { once: true })
  }

  try {
    const response = await fetch(fullUrl, {
      method: config.method,
      headers,
      body: payload,
      credentials: options.credentials ?? 'include',
      signal: controller.signal,
    })

    const data = await readBody(response)

    if (!response.ok) {
      throw new HttpError(
        serverErrorMessage(data) ?? `Falha na requisição ${config.method} ${options.url}.`,
        {
          config,
          code: response.status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST',
          response: {
            status: response.status,
            statusText: response.statusText,
            data,
            headers: readHeaders(response.headers),
          },
        },
      )
    }

    return {
      status: response.status,
      statusText: response.statusText,
      headers: readHeaders(response.headers),
      data,
    }
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (timedOut) {
      throw new HttpError('Tempo de resposta da API excedido.', {
        config,
        code: 'ECONNABORTED',
        cause: error,
      })
    }
    if (options.signal?.aborted) throw createAbortError()
    throw new HttpError('Não foi possível conectar à API.', {
      config,
      code: 'ERR_NETWORK',
      cause: error,
    })
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    options.signal?.removeEventListener('abort', onExternalAbort)
  }
}
