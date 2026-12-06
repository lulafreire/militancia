import type { IncomingMessage } from 'node:http'

/**
 * Adaptador entre o servidor HTTP do Node e a Web Platform.
 *
 * A API é escrita contra `Request`/`Response` (Web Platform), para rodar igual na Vercel e
 * no dev server do Vite (ADR 0004 — API no mesmo domínio do front). Este módulo faz a
 * ponte para o `node:http`, que é o que o Vite usa por baixo.
 *
 * As funções recebem e devolvem objetos simples, o que permite testá-las sem subir
 * servidor nenhum.
 */

/** Métodos que podem carregar corpo. */
const METHODS_WITH_BODY = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * Superfície mínima da resposta do Node usada por `sendWebResponse`.
 *
 * Deliberadamente menor que `ServerResponse`: assim o teste pode usar um dublê simples
 * e o adaptador não depende de detalhes internos do Node.
 */
export interface HttpResponseSink {
  statusCode: number
  setHeader(name: string, value: string | number | readonly string[]): void
  write(chunk: Uint8Array): boolean
  end(chunk?: Uint8Array): void
}

/** Converte os cabeçalhos do Node (`IncomingHttpHeaders`) em `Headers`. */
function toHeaders(source: IncomingMessage['headers']): Headers {
  const headers = new Headers()
  for (const [name, value] of Object.entries(source)) {
    if (value === undefined) continue
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item)
    } else {
      headers.set(name, value)
    }
  }
  return headers
}

/**
 * Indica se a requisição traz corpo.
 *
 * Sem `Content-Length` nem `Transfer-Encoding` não há corpo por contrato — e esperar pelo
 * fim do stream bloquearia a requisição.
 */
function hasBody(req: IncomingMessage): boolean {
  const contentLength = req.headers['content-length']
  if (contentLength !== undefined) return Number(contentLength) > 0
  return req.headers['transfer-encoding'] !== undefined
}

/** Lê o corpo da requisição como bytes (o `Request` aceita `Buffer` diretamente). */
async function readBody(req: IncomingMessage): Promise<Buffer | undefined> {
  const method = (req.method ?? 'GET').toUpperCase()
  if (!METHODS_WITH_BODY.has(method) || !hasBody(req)) return undefined

  const chunks: Buffer[] = []
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  }
  if (chunks.length === 0) return undefined
  return Buffer.concat(chunks)
}

/**
 * Converte uma requisição do Node em uma `Request` da Web Platform.
 *
 * A URL é montada a partir do cabeçalho `Host`, para que o `pathname` e a query string
 * cheguem intactos ao roteador da API.
 */
export async function toWebRequest(req: IncomingMessage): Promise<Request> {
  const host = req.headers.host ?? 'localhost'
  const protocol = (req.socket as { encrypted?: boolean }).encrypted ? 'https' : 'http'
  const url = new URL(req.url ?? '/', `${protocol}://${host}`)

  const body = await readBody(req)
  return new Request(url.toString(), {
    method: (req.method ?? 'GET').toUpperCase(),
    headers: toHeaders(req.headers),
    // `Buffer` é corpo válido para o `fetch` do Node (undici); os projetos de
    // compilação divergem no `BodyInit` (DOM × undici), daí o caminho via
    // `RequestInit['body']`, presente nos dois.
    ...(body ? { body: body as unknown as RequestInit['body'] } : {}),
  })
}

/** Lê os valores de `Set-Cookie` de uma `Response` (pode haver mais de um). */
function setCookieValues(response: Response): string[] {
  const withGetter = response.headers as Headers & { getSetCookie?: () => string[] }
  if (typeof withGetter.getSetCookie === 'function') return withGetter.getSetCookie()
  const single = response.headers.get('set-cookie')
  return single ? [single] : []
}

/**
 * Escreve uma `Response` da Web Platform na resposta do Node.
 *
 * Os cookies `Set-Cookie` são enviados um a um — o Node não os junta numa única cabeça,
 * e isso quebraria a rotação do refresh token (que precisa remover o cookie antigo e
 * definir o novo).
 */
export async function sendWebResponse(res: HttpResponseSink, response: Response): Promise<void> {
  res.statusCode = response.status

  response.headers.forEach((value, name) => {
    if (name.toLowerCase() === 'set-cookie') return
    res.setHeader(name, value)
  })

  const cookies = setCookieValues(response)
  if (cookies.length > 0) res.setHeader('Set-Cookie', cookies)

  if (!response.body) {
    res.end()
    return
  }

  const reader = response.body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) res.write(value)
    }
  } finally {
    reader.releaseLock()
  }

  res.end()
}
