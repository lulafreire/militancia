// Verifica o plugin que monta a API no dev server do Vite (mesma origem do front).
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { IncomingMessage } from 'node:http'
import { Socket } from 'node:net'
import { apiDevPlugin } from '../server/dev/apiDevPlugin.js'
import type { HttpResponseSink } from '../server/lib/httpAdapter.js'

/** Middleware registrado pelo plugin. */
type Middleware = (
  req: IncomingMessage,
  res: HttpResponseSink,
  next: (error?: unknown) => void,
) => void

/** Servidor do Vite falso: só o `middlewares.use` é usado pelo plugin. */
function makeViteServer(): {
  server: { middlewares: { use: (fn: Middleware) => void } }
  middleware: () => Middleware
} {
  let registered: Middleware | undefined
  return {
    server: {
      middlewares: {
        use(fn: Middleware) {
          registered = fn
        },
      },
    },
    middleware: () => {
      if (!registered) throw new Error('o plugin não registrou nenhum middleware')
      return registered
    },
  }
}

/** Requisição do Node mínima. */
function makeRequest(url: string, method = 'GET'): IncomingMessage {
  const req = new IncomingMessage(new Socket())
  req.method = method
  req.url = url
  req.headers = { host: 'localhost:5173' }
  return req
}

/** Resposta do Node mínima (compatível com `HttpResponseSink`). */
function makeResponse(): {
  res: HttpResponseSink
  status: () => number
  body: () => string
} {
  const chunks: Buffer[] = []
  const res: HttpResponseSink = {
    statusCode: 0,
    setHeader() {},
    write(chunk: Uint8Array) {
      chunks.push(Buffer.from(chunk))
      return true
    },
    end(chunk?: Uint8Array) {
      if (chunk) chunks.push(Buffer.from(chunk))
    },
  }
  return {
    res,
    status: () => res.statusCode,
    body: () => Buffer.concat(chunks).toString('utf8'),
  }
}

/** Executa o middleware e devolve o que ele respondeu. */
async function call(middleware: Middleware, url: string) {
  const capture = makeResponse()
  let nextCalled = false
  let nextError: unknown

  middleware(makeRequest(url), capture.res, (error?: unknown) => {
    nextCalled = true
    nextError = error
  })

  // O middleware responde de forma assíncrona: espera a microtask queue drenar.
  await new Promise((resolve) => setTimeout(resolve, 50))

  return { ...capture, nextCalled, nextError }
}

/**
 * Executa o hook `configureServer` do plugin.
 *
 * No Vite o hook pode ser uma função ou um objeto `{ handler, order }`, então os
 * dois formatos são tratados.
 */
function configure(plugin: ReturnType<typeof apiDevPlugin>, server: unknown): void {
  const hook = plugin.configureServer
  if (!hook) throw new Error('o plugin não define configureServer')
  const handler = typeof hook === 'function' ? hook : hook.handler
  // O hook do Vite espera um contexto (`this`) com o plugin mínimo.
  handler.call({} as never, server as never)
}

describe('plugin da API no dev server', () => {
  it('se registra como plugin do Vite', () => {
    const plugin = apiDevPlugin('test')

    expect(plugin.name).toBe('militancia:api-dev')
    expect(plugin.apply).toBe('serve')
  })

  it('responde em /api com o handler da API', async () => {
    const { server, middleware } = makeViteServer()
    configure(apiDevPlugin('test'), server)

    const response = await call(middleware(), '/api/health')

    expect(response.nextCalled).toBe(false)
    expect(response.status()).toBe(200)
    expect(JSON.parse(response.body())).toMatchObject({ service: 'militancia-api' })
  })

  it('ignora caminhos que não são da API (a SPA continua sendo servida)', async () => {
    const { server, middleware } = makeViteServer()
    configure(apiDevPlugin('test'), server)

    const response = await call(middleware(), '/')

    expect(response.nextCalled).toBe(true)
    expect(response.nextError).toBeUndefined()
  })
})
