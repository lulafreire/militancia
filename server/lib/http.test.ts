// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  errorResponse,
  json,
  methodNotAllowedResponse,
  noContent,
  notFoundResponse,
  notImplementedResponse,
  toErrorResponse,
  validationErrorResponse,
} from './http.js'
import { HttpError } from './types.js'

describe('json', () => {
  it('serializa o corpo e define o content-type', async () => {
    const response = json({ ok: true }, 201)
    expect(response.status).toBe(201)
    expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8')
    await expect(response.json()).resolves.toEqual({ ok: true })
  })

  it('nunca permite cache da resposta', () => {
    expect(json({}).headers.get('Cache-Control')).toBe('no-store')
  })

  it('aceita cabeçalhos extras', () => {
    expect(json({}, 200, { 'X-Test': '1' }).headers.get('X-Test')).toBe('1')
  })
})

describe('noContent', () => {
  it('devolve 204 sem corpo', async () => {
    const response = noContent()
    expect(response.status).toBe(204)
    await expect(response.text()).resolves.toBe('')
  })

  it('aceita cabeçalhos extras', () => {
    expect(noContent({ Allow: 'GET' }).headers.get('Allow')).toBe('GET')
  })
})

describe('errorResponse', () => {
  it('omite o código quando não informado', async () => {
    const response = errorResponse(400, 'Erro.')
    await expect(response.json()).resolves.toEqual({ message: 'Erro.' })
  })

  it('inclui o código quando informado', async () => {
    const response = errorResponse(400, 'Erro.', 'validation_error')
    await expect(response.json()).resolves.toEqual({ message: 'Erro.', code: 'validation_error' })
  })
})

describe('toErrorResponse', () => {
  it('preserva o status e o código de um HttpError', async () => {
    const response = toErrorResponse(new HttpError(403, 'Proibido.', 'forbidden'))
    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toEqual({ message: 'Proibido.', code: 'forbidden' })
  })

  it('não vaza detalhes de erros desconhecidos', async () => {
    const response = toErrorResponse(new Error('stack trace interno'))
    expect(response.status).toBe(500)
    await expect(response.json()).resolves.toEqual({
      message: 'Erro interno do servidor.',
      code: 'internal_error',
    })
  })
})

describe('respostas de erro do contrato', () => {
  it('notFoundResponse usa o status 404', () => {
    expect(notFoundResponse('/nao-existe').status).toBe(404)
  })

  it('methodNotAllowedResponse lista os métodos aceitos no Allow', () => {
    const response = methodNotAllowedResponse(['GET', 'PUT'])
    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('GET, PUT')
  })

  it('notImplementedResponse identifica a operação pendente', async () => {
    const response = notImplementedResponse('listMembers')
    expect(response.status).toBe(501)
    await expect(response.json()).resolves.toEqual({
      message: 'Operação ainda não implementada (listMembers).',
      code: 'not_implemented',
    })
  })

  it('validationErrorResponse usa o status 400', () => {
    expect(validationErrorResponse('Payload inválido.').status).toBe(400)
  })
})
