// Verifica a ponte entre o servidor HTTP do Node e a Web Platform (`Request`/`Response`).
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { IncomingMessage } from 'node:http'
import { Socket } from 'node:net'
import { sendWebResponse, toWebRequest } from '../server/lib/httpAdapter.js'
import type { HttpResponseSink } from '../server/lib/httpAdapter.js'

/** Cria uma `IncomingMessage` mínima, com o corpo fornecido. */
function makeRequest(options: {
  method?: string
  url?: string
  headers?: Record<string, string | string[]>
  body?: string
}): IncomingMessage {
  const req = new IncomingMessage(new Socket())
  req.method = options.method ?? 'GET'
  req.url = options.url ?? '/api/health'
  for (const [name, value] of Object.entries(options.headers ?? {})) {
    req.headers[name] = value
  }
  if (options.body !== undefined) {
    const payload = Buffer.from(options.body)
    req.headers['content-length'] = String(payload.length)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(req as any)[Symbol.asyncIterator] = async function* () {
      yield payload
    }
  }
  return req
}

/** Dublê da resposta do Node que captura o que foi escrito. */
function makeResponse(): {
  res: HttpResponseSink
  status: () => number
  headers: () => Record<string, unknown>
  body: () => string
} {
  const chunks: Buffer[] = []
  const headers: Record<string, unknown> = {}
  const res: HttpResponseSink = {
    statusCode: 0,
    setHeader(name: string, value: string | number | readonly string[]) {
      headers[name.toLowerCase()] = value
    },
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
    headers: () => headers,
    body: () => Buffer.concat(chunks).toString('utf8'),
  }
}

describe('adaptador HTTP (Node ↔ Web Platform)', () => {
  describe('toWebRequest', () => {
    it('monta a URL a partir do cabeçalho Host', async () => {
      const request = await toWebRequest(
        makeRequest({ url: '/api/admin/members?page=2', headers: { host: 'localhost:5173' } }),
      )

      expect(request.url).toBe('http://localhost:5173/api/admin/members?page=2')
      expect(request.method).toBe('GET')
    })

    it('preserva o método e os cabeçalhos', async () => {
      const request = await toWebRequest(
        makeRequest({
          method: 'PATCH',
          url: '/api/admin/members/m1/role',
          headers: { host: 'api.exemplo.org', authorization: 'Bearer abc' },
        }),
      )

      expect(request.method).toBe('PATCH')
      expect(request.headers.get('authorization')).toBe('Bearer abc')
    })

    it('leva o corpo JSON para a requisição', async () => {
      const request = await toWebRequest(
        makeRequest({
          method: 'POST',
          url: '/api/auth/login',
          headers: { host: 'localhost', 'content-type': 'application/json' },
          body: JSON.stringify({ email: 'ana@example.org' }),
        }),
      )

      await expect(request.json()).resolves.toEqual({ email: 'ana@example.org' })
    })

    it('não cria corpo em requisições sem payload', async () => {
      const request = await toWebRequest(makeRequest({ method: 'GET' }))

      expect(request.body).toBeNull()
    })

    it('não espera corpo em método que costuma não ter um', async () => {
      const request = await toWebRequest(makeRequest({ method: 'DELETE', url: '/api/posts/p1' }))

      expect(request.body).toBeNull()
    })
  })

  describe('sendWebResponse', () => {
    it('escreve o status, os cabeçalhos e o corpo', async () => {
      const capture = makeResponse()

      await sendWebResponse(
        capture.res,
        new Response('{"ok":true}', {
          status: 201,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        }),
      )

      expect(capture.status()).toBe(201)
      expect(capture.headers()['content-type']).toBe('application/json')
      expect(capture.headers()['cache-control']).toBe('no-store')
      expect(capture.body()).toBe('{"ok":true}')
    })

    it('envia cada Set-Cookie separadamente', async () => {
      const capture = makeResponse()
      const headers = new Headers()
      headers.append('Set-Cookie', 'refresh_token=a; Path=/; HttpOnly')
      headers.append('Set-Cookie', 'outro=b; Path=/; HttpOnly')

      await sendWebResponse(capture.res, new Response(null, { status: 204, headers }))

      expect(capture.headers()['set-cookie']).toEqual([
        'refresh_token=a; Path=/; HttpOnly',
        'outro=b; Path=/; HttpOnly',
      ])
    })

    it('trata resposta sem corpo (204)', async () => {
      const capture = makeResponse()

      await sendWebResponse(capture.res, new Response(null, { status: 204 }))

      expect(capture.status()).toBe(204)
      expect(capture.body()).toBe('')
    })
  })
})
