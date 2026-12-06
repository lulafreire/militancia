// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createApiHandler, normalizeApiPath, resolveApiPath } from './app.js'
import { json } from './lib/http.js'
import { isPendingHandler } from './routes/pending.js'
import { routes } from './routes/index.js'
import type { Logger } from './lib/logger.js'
import { HttpError } from './lib/types.js'
import type { Route } from './lib/types.js'

const silentLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
}

const testRoutes: Route[] = [
  {
    method: 'GET',
    path: '/echo',
    operationId: 'echo',
    handler: (context) => json({ path: context.path, params: context.params, body: context.body }),
  },
  {
    method: 'POST',
    path: '/echo',
    operationId: 'echoPost',
    handler: (context) => json({ body: context.body }),
  },
  {
    method: 'GET',
    path: '/items/:itemId',
    operationId: 'getItem',
    handler: (context) => json({ path: context.path, params: context.params }),
  },
  {
    method: 'GET',
    path: '/boom',
    operationId: 'boom',
    handler: () => {
      throw new Error('detalhe interno que não pode vazar')
    },
  },
  {
    method: 'GET',
    path: '/teapot',
    operationId: 'teapot',
    handler: () => {
      throw new HttpError(418, 'Sou um bule de chá.', 'teapot')
    },
  },
]

const handler = createApiHandler({ routes: testRoutes, logger: silentLogger })

describe('normalizeApiPath', () => {
  it('garante a barra inicial', () => {
    expect(normalizeApiPath('members')).toBe('/members')
  })

  it('remove barras duplicadas e a barra final', () => {
    expect(normalizeApiPath('//members//me//')).toBe('/members/me')
  })

  it('mantém a raiz', () => {
    expect(normalizeApiPath('/')).toBe('/')
  })
})

describe('resolveApiPath', () => {
  it('remove o prefixo /api do pathname', () => {
    expect(resolveApiPath(new URL('https://exemplo.org/api/members'))).toBe('/members')
  })

  it('usa o parâmetro `path` quando o pathname foi substituído pelo rewrite', () => {
    expect(resolveApiPath(new URL('https://exemplo.org/api?path=members/me'))).toBe('/members/me')
  })

  it('prioriza o parâmetro `path` (que a plataforma preenche) sobre o pathname', () => {
    // Em produção a Vercel preserva o pathname E injeta `?path=...`; a query
    // string é a fonte que a plataforma preenche, então tem prioridade.
    expect(resolveApiPath(new URL('https://exemplo.org/api/members?path=posts'))).toBe('/posts')
  })

  it('não confunde o prefixo /api com caminhos parecidos', () => {
    expect(resolveApiPath(new URL('https://exemplo.org/apifoo'))).toBe('/apifoo')
  })
})

describe('handler da API', () => {
  it('responde 200 com o corpo desserializado', async () => {
    const response = await handler(
      new Request('https://exemplo.org/api/echo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: 'Ana' }),
      }),
    )
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ body: { nome: 'Ana' } })
  })

  it('extrai os parâmetros de caminho', async () => {
    const response = await handler(new Request('https://exemplo.org/api/items/m1'))
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      path: '/items/m1',
      params: { itemId: 'm1' },
    })
  })

  it('responde 404 para caminhos inexistentes', async () => {
    const response = await handler(new Request('https://exemplo.org/api/nao-existe'))
    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toMatchObject({ code: 'not_found' })
  })

  it('responde 405 com o cabeçalho Allow quando o método não existe', async () => {
    const response = await handler(
      new Request('https://exemplo.org/api/boom', { method: 'DELETE' }),
    )
    expect(response.status).toBe(405)
    expect(response.headers.get('Allow')).toBe('GET')
  })

  it('responde 204 com Allow em preflight OPTIONS', async () => {
    const response = await handler(
      new Request('https://exemplo.org/api/echo', { method: 'OPTIONS' }),
    )
    expect(response.status).toBe(204)
    expect(response.headers.get('Allow')).toBe('GET, POST')
  })

  it('responde 400 quando o corpo não é JSON válido', async () => {
    const response = await handler(
      new Request('https://exemplo.org/api/echo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{inválido',
      }),
    )
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({ code: 'invalid_json' })
  })

  it('não vaza detalhes de erros internos', async () => {
    const response = await handler(new Request('https://exemplo.org/api/boom'))
    expect(response.status).toBe(500)
    await expect(response.json()).resolves.toEqual({
      message: 'Erro interno do servidor.',
      code: 'internal_error',
    })
  })

  it('preserva o status de erros HTTP lançados pelo handler', async () => {
    const response = await handler(new Request('https://exemplo.org/api/teapot'))
    expect(response.status).toBe(418)
    await expect(response.json()).resolves.toEqual({
      message: 'Sou um bule de chá.',
      code: 'teapot',
    })
  })

  it('aceita corpo vazio', async () => {
    const response = await handler(
      new Request('https://exemplo.org/api/echo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ body: undefined })
  })
})

describe('tabela de rotas real', () => {
  const realHandler = createApiHandler({ logger: silentLogger })

  it('responde 501 nas operações ainda pendentes', async () => {
    // A operação pendente é descoberta pela tabela de rotas, e não fixada aqui:
    // a cada sprint entregue, uma rota deixa de estar pendente, e o teste
    // continuaria verificando o comportamento (501) sem depender do endereço.
    const pendingRoute = routes.find((route) => isPendingHandler(route.handler))
    expect(pendingRoute).toBeDefined()

    const response = await realHandler(
      new Request(`https://exemplo.org/api${pendingRoute?.path ?? ''}`, {
        method: pendingRoute?.method ?? 'GET',
      }),
    )
    expect(response.status).toBe(501)
    await expect(response.json()).resolves.toMatchObject({ code: 'not_implemented' })
  })

  it('responde 200 no health check', async () => {
    const response = await realHandler(new Request('https://exemplo.org/api/health'))
    expect(response.status).toBe(200)
    const payload = (await response.json()) as {
      status: string
      apiVersion: string
      path: string
      url: string
    }
    expect(payload.status).toBe('ok')
    expect(payload.apiVersion).toBe('1.1.0')
    // `url` é o caminho como a plataforma entregou; `path` é o resolvido pela API.
    expect(payload.url).toBe('/api/health')
    expect(payload.path).toBe('/health')
  })
})
