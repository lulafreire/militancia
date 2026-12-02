// @vitest-environment node
import { describe, expect, it } from 'vitest'
import handler from '../api/index.js'

/**
 * Teste do entry point da Vercel.
 *
 * O arquivo mora **fora** de `api/` de propósito: a Vercel transforma **todo** arquivo em
 * `api/` numa função serverless, e um arquivo de teste dentro dela viraria uma segunda
 * lambda (sem handler, quebrando o deploy).
 */
describe('função da API na Vercel', () => {
  it('atende o health check', async () => {
    const response = await handler.fetch(
      new Request('https://militancia.lulafreire.com.br/api/health'),
    )
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({ service: 'militancia-api' })
  })

  it('responde 404 para rota inexistente', async () => {
    const response = await handler.fetch(
      new Request('https://militancia.lulafreire.com.br/api/nao-existe'),
    )
    expect(response.status).toBe(404)
  })

  it('despacha rotas com parâmetros de caminho', async () => {
    const response = await handler.fetch(
      new Request('https://militancia.lulafreire.com.br/api/members/m1'),
    )
    expect(response.status).toBe(501)
    await expect(response.json()).resolves.toMatchObject({
      message: 'Operação ainda não implementada (getMember).',
    })
  })
})
