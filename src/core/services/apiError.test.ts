import { beforeAll, describe, expect, it } from 'vitest'
import { AxiosError, type AxiosResponse } from 'axios'
import i18n from '@/core/i18n'
import {
  getApiErrorMessage,
  getErrorStatus,
  getServerMessage,
  isUnauthorizedError,
} from '@/core/services/apiError'

function apiError(status: number, data?: unknown): AxiosError {
  const response = {
    status,
    data,
    headers: {},
    config: { headers: {} },
  } as unknown as AxiosResponse
  return new AxiosError('falha', 'ERR_BAD_REQUEST', undefined, undefined, response)
}

describe('apiError (tratamento centralizado de erros)', () => {
  beforeAll(async () => {
    if (!i18n.isInitialized) {
      await new Promise((resolve) => i18n.on('initialized', resolve))
    }
  })

  it('extrai o status HTTP', () => {
    expect(getErrorStatus(apiError(404))).toBe(404)
    expect(getErrorStatus(new Error('boom'))).toBeUndefined()
  })

  it('identifica erros de autenticação/autorização', () => {
    expect(isUnauthorizedError(apiError(401))).toBe(true)
    expect(isUnauthorizedError(apiError(403))).toBe(true)
    expect(isUnauthorizedError(apiError(500))).toBe(false)
    expect(isUnauthorizedError(new Error('boom'))).toBe(false)
  })

  it('usa a mensagem enviada pelo backend', () => {
    expect(getServerMessage(apiError(409, { message: 'E-mail já confirmado' }))).toBe(
      'E-mail já confirmado',
    )
    expect(getServerMessage(apiError(409, { detail: 'Detalhe' }))).toBe('Detalhe')
    expect(getServerMessage(apiError(409, { error: 'Erro' }))).toBe('Erro')
    expect(getServerMessage(apiError(409, 'Texto simples'))).toBe('Texto simples')
    expect(getServerMessage(apiError(409))).toBeUndefined()
  })

  it('traduz erros por status quando o backend não manda mensagem', () => {
    expect(getApiErrorMessage(apiError(404))).toBe('Registro não encontrado.')
    expect(getApiErrorMessage(apiError(403))).toBe('Você não tem permissão para esta ação.')
    expect(getApiErrorMessage(apiError(409))).toBe('Esta ação já foi realizada.')
    expect(getApiErrorMessage(apiError(429))).toBe('Muitas tentativas. Aguarde um instante.')
    expect(getApiErrorMessage(apiError(500))).toBe('Erro no servidor. Tente novamente mais tarde.')
  })

  it('traduz erro de rede e mantém o fallback para erros comuns', () => {
    const networkError = new AxiosError('sem rede', 'ERR_NETWORK')
    expect(getApiErrorMessage(networkError)).toBe(
      'Sem conexão com o servidor. Verifique sua internet.',
    )
    expect(getApiErrorMessage(new Error('boom'), 'auth.wrongCredentials')).toBe(
      'Não foi possível entrar. Verifique os dados.',
    )
  })
})
