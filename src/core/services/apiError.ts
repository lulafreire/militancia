import axios from 'axios'
import i18n from '@/core/i18n'

interface ApiErrorPayload {
  message?: string
  detail?: string
  error?: string
}

// Status HTTP do erro (undefined em erros de rede/sem resposta).
export function getErrorStatus(error: unknown): number | undefined {
  if (axios.isAxiosError(error)) return error.response?.status
  if (typeof error === 'object' && error !== null && 'response' in error) {
    const response = (error as { response?: { status?: number } }).response
    return typeof response?.status === 'number' ? response.status : undefined
  }
  return undefined
}

// Erro de autenticação/autorização (401/403).
export function isUnauthorizedError(error: unknown): boolean {
  const status = getErrorStatus(error)
  return status === 401 || status === 403
}

// Mensagem enviada pelo backend (quando existir).
export function getServerMessage(error: unknown): string | undefined {
  if (!axios.isAxiosError(error)) return undefined
  const data = error.response?.data as ApiErrorPayload | string | undefined
  if (typeof data === 'string') return data.trim() || undefined
  if (data && typeof data === 'object') {
    return data.message?.trim() || data.detail?.trim() || data.error?.trim() || undefined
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

  if (axios.isAxiosError(error) && !error.response) return i18n.t('errors.network')
  const status = getErrorStatus(error)
  if (status && status >= 500) return i18n.t('errors.server')
  return i18n.t(fallbackKey)
}
