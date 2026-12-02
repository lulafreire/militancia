// @vitest-environment node
import { describe, expect, it } from 'vitest'
import handler from './index'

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
