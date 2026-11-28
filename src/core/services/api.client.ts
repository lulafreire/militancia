import { appConfig } from '@/core/config/appConfig'
import { queryClient } from '@/core/queryClient'
import { isHttpError } from '@/core/services/httpError'
import { httpFetch } from '@/core/services/httpFetch'
import { refreshAccessToken } from '@/core/services/tokenRefresh'
import { useAuthStore } from '@/core/stores/auth.store'

/**
 * Cliente HTTP central da aplicação.
 *
 * Implementado sobre a API nativa `fetch` (sem axios), mas mantém a mesma
 * superfície usada pelo restante do front: `apiClient.get/post/put/patch/delete`
 * e `apiClient.request`, sempre devolvendo `{ data }`.
 *
 * Em modo mock não é usado; fica pronto para a API real.
 */

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface RequestConfig {
  /** Query string. Valores `null`/`undefined` são ignorados. */
  params?: Record<string, unknown>
  /** Corpo da requisição (serializado como JSON). */
  data?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
  /** Timeout em milissegundos (padrão: 15 s). */
  timeout?: number
  /** `false` desliga o envio de cookies (padrão: `true`). */
  withCredentials?: boolean
}

export interface RequestOptions extends RequestConfig {
  method: HttpMethod | string
  url: string
}

export interface ApiResponse<T = unknown> {
  data: T
  status: number
  statusText: string
  headers: Record<string, string>
}

const DEFAULT_TIMEOUT_MS = 15_000

interface InternalRequest extends RequestOptions {
  _retry?: boolean
}

function isAuthEndpoint(url?: string): boolean {
  if (!url) return false
  return (
    url.includes('/auth/login') || url.includes('/auth/refresh') || url.includes('/auth/logout')
  )
}

// Encerra a sessão local e limpa o cache (chamado quando o 401 não pode ser recuperado).
export function endSession(): void {
  useAuthStore.getState().expire()
  queryClient.clear()
}

async function execute<T>(options: InternalRequest): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = { ...options.headers }
  const token = useAuthStore.getState().token
  if (token && !headers.Authorization && !headers.authorization) {
    headers.Authorization = `Bearer ${token}`
  }

  const result = await httpFetch({
    url: options.url,
    baseUrl: appConfig.apiBaseUrl,
    method: options.method,
    params: options.params,
    body: options.data,
    headers,
    signal: options.signal,
    timeoutMs: options.timeout ?? DEFAULT_TIMEOUT_MS,
    credentials: options.withCredentials === false ? 'same-origin' : 'include',
  })

  return {
    data: result.data as T,
    status: result.status,
    statusText: result.statusText,
    headers: result.headers,
  }
}

async function request<T = unknown>(options: RequestOptions): Promise<ApiResponse<T>> {
  const internal: InternalRequest = { ...options }

  try {
    return await execute<T>(internal)
  } catch (error) {
    if (!isHttpError(error) || error.response?.status !== 401) throw error

    // Login/refresh não devem disparar logout nem nova tentativa.
    if (isAuthEndpoint(internal.url)) throw error

    if (internal._retry) {
      endSession()
      throw error
    }

    // Tenta renovar a sessão uma única vez antes de encerrá-la.
    internal._retry = true
    const token = await refreshAccessToken()
    if (!token) {
      endSession()
      throw error
    }

    internal.headers = { ...internal.headers, Authorization: `Bearer ${token}` }
    return execute<T>(internal)
  }
}

export const apiClient = {
  get<T = unknown>(url: string, config?: RequestConfig): Promise<ApiResponse<T>> {
    return request<T>({ ...config, method: 'GET', url })
  },
  post<T = unknown>(
    url: string,
    data?: unknown,
    config?: RequestConfig,
  ): Promise<ApiResponse<T>> {
    return request<T>({ ...config, method: 'POST', url, data: config?.data ?? data })
  },
  put<T = unknown>(url: string, data?: unknown, config?: RequestConfig): Promise<ApiResponse<T>> {
    return request<T>({ ...config, method: 'PUT', url, data: config?.data ?? data })
  },
  patch<T = unknown>(
    url: string,
    data?: unknown,
    config?: RequestConfig,
  ): Promise<ApiResponse<T>> {
    return request<T>({ ...config, method: 'PATCH', url, data: config?.data ?? data })
  },
  delete<T = unknown>(url: string, config?: RequestConfig): Promise<ApiResponse<T>> {
    return request<T>({ ...config, method: 'DELETE', url })
  },
  request<T = unknown>(options: RequestOptions): Promise<ApiResponse<T>> {
    return request<T>(options)
  },
}

export async function delay(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}
