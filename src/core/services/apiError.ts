import i18n from '@/core/i18n'
import { isHttpError } from '@/core/services/httpError'

interface ApiErrorPayload {
  message?: string
  detail?: string
  error?: string
}

interface ErrorResponseLike {
  status?: number
  data?: unknown
}

/** Lê `error.response` de qualquer erro que carregue a resposta do servidor. */
function readErrorResponse(error: unknown): ErrorResponseLike | undefined {
  if (typeof error !== 'object' || error === null || !('response' in error)) return undefined
  const response = (error as { response?: unknown }).response
  if (typeof response !== 'object' || response === null) return undefined
  return response as ErrorResponseLike
}

// Status HTTP do erro (undefined em erros de rede/sem resposta).
export function getErrorStatus(error: unknown): number | undefined {
  const status = readErrorResponse(error)?.status
  return typeof status === 'number' ? status : undefined
}

// Erro de autenticação/autorização (401/403).
export function isUnauthorizedError(error: unknown): boolean {
  const status = getErrorStatus(error)
  return status === 401 || status === 403
}

// Mensagem enviada pelo backend (quando existir).
export function getServerMessage(error: unknown): string | undefined {
  const data = readErrorResponse(error)?.data
  if (typeof data === 'string') return data.trim() || undefined
  if (data && typeof data === 'object') {
    const payload = data as ApiErrorPayload
    return payload.message?.trim() || payload.detail?.trim() || payload.error?.trim() || undefined
  }
  return undefined
}

// Tradução centralizada de erros de API/rede.
export function getApiErrorMessage(error: unknown, fallbackKey = 'common.error'): string {
  const serverMessage = getServerMessage(error)
  if (serverMessage) return serverMessage

  switch (getErrorStatus(error)) {
    case 400:
      return i18n.t('errors.badRequest')
    case 401:
      return i18n.t('errors.unauthorized')
    case 403:
      return i18n.t('errors.forbidden')
    case 404:
      return i18n.t('errors.resourceNotFound')
    case 409:
      return i18n.t('errors.conflict')
    case 429:
      return i18n.t('errors.rateLimited')
    default:
      break
  }

  if (isHttpError(error) && !error.response) return i18n.t('errors.network')
  const status = getErrorStatus(error)
  if (status && status >= 500) return i18n.t('errors.server')
  return i18n.t(fallbackKey)
}
