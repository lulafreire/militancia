// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sendPushToMember } from './push.js'
import { query } from './db.js'
import { logger } from './logger.js'

const { setVapidDetails, sendNotification } = vi.hoisted(() => ({
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn(),
}))

vi.mock('web-push', () => ({ setVapidDetails, sendNotification }))

const ENV_COM_VAPID = {
  NODE_ENV: 'test' as const,
  LOG_LEVEL: 'error' as const,
  DATABASE_URL: 'postgresql://u:p@host/db?sslmode=verify-full',
  RESEND_API_KEY: 're_test_1234567890abcdef',
  EMAIL_FROM: 'contato@lulafreire.com.br',
  SESSION_SECRET: 'teste-de-sessao-com-mais-de-32-caracteres',
  VAPID_PUBLIC_KEY: 'chave-publica-vapid',
  VAPID_PRIVATE_KEY: 'chave-privada-vapid',
}

vi.mock('./env.js', () => ({
  parseEnv: vi.fn(() => ({ ok: true, env: ENV_COM_VAPID })),
  getEnv: vi.fn(() => ENV_COM_VAPID),
}))

vi.mock('./db.js', () => ({
  query: vi.fn(),
  getPool: vi.fn(() => ({})),
}))

function assinatura(
  overrides: Partial<{ id: string; endpoint: string; p256dh: string | null; auth: string | null }> = {},
) {
  return {
    id: 's1',
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    p256dh: 'chave-p256dh',
    auth: 'chave-auth',
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  sendNotification.mockResolvedValue(undefined)
  vi.spyOn(logger, 'warn').mockImplementation(() => {})
  vi.spyOn(logger, 'error').mockImplementation(() => {})
  vi.spyOn(logger, 'info').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('sendPushToMember (C3)', () => {
  it('configura o VAPID uma vez e entrega o payload JSON', async () => {
    vi.mocked(query).mockResolvedValueOnce([assinatura()])

    await sendPushToMember('m1', { title: 'Novo comentário', body: 'Bora!', url: '/feed', tag: 'comentario' })

    expect(setVapidDetails).toHaveBeenCalledWith(
      'mailto:contato@lulafreire.com.br',
      'chave-publica-vapid',
      'chave-privada-vapid',
    )
    expect(sendNotification).toHaveBeenCalledTimes(1)
    const [sub, corpo] = vi.mocked(sendNotification).mock.calls[0]
    expect(sub.endpoint).toBe('https://fcm.googleapis.com/fcm/send/abc')
    expect(JSON.parse(corpo as string)).toEqual({
      title: 'Novo comentário',
      body: 'Bora!',
      url: '/feed',
      tag: 'comentario',
    })
  })

  it('não envia nada sem credenciais VAPID no ambiente', async () => {
    const { getEnv } = await import('./env.js')
    vi.mocked(getEnv).mockReturnValueOnce({ ...ENV_COM_VAPID, VAPID_PUBLIC_KEY: undefined, VAPID_PRIVATE_KEY: undefined })

    await sendPushToMember('m1', { title: 'T', body: 'B' })

    expect(sendNotification).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalledWith('push ignorado: credenciais VAPID ausentes', expect.anything())
  })

  it('pula assinatura sem chaves e respeita o opt-in (JOIN filtra)', async () => {
    vi.mocked(query).mockResolvedValueOnce([assinatura({ p256dh: null, auth: null })])

    await sendPushToMember('m1', { title: 'T', body: 'B' })

    expect(sendNotification).not.toHaveBeenCalled()
    // Sem preferência habilitada o SELECT nem devolve linha — nada a apagar.
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('remove a assinatura morta (404/410) e segue para as demais', async () => {
    vi.mocked(query).mockResolvedValueOnce([assinatura({ id: 's1' }), assinatura({ id: 's2', endpoint: 'https://fcm.googleapis.com/fcm/send/xyz' })])
    sendNotification.mockRejectedValueOnce(Object.assign(new Error('gone'), { statusCode: 410 }))
    sendNotification.mockResolvedValueOnce(undefined)
    vi.mocked(query).mockResolvedValueOnce([]) // DELETE da morta

    await sendPushToMember('m1', { title: 'T', body: 'B' })

    expect(sendNotification).toHaveBeenCalledTimes(2)
    const [sqlDelete, paramsDelete] = vi.mocked(query).mock.calls[1]
    expect(sqlDelete).toContain('DELETE FROM push_subscriptions')
    expect(paramsDelete).toEqual(['s1'])
  })

  it('falha de entrega não quebra o fluxo nem apaga a assinatura', async () => {
    vi.mocked(query).mockResolvedValueOnce([assinatura()])
    sendNotification.mockRejectedValueOnce(Object.assign(new Error('boom'), { statusCode: 503 }))

    await expect(sendPushToMember('m1', { title: 'T', body: 'B' })).resolves.toBeUndefined()

    expect(query).toHaveBeenCalledTimes(1) // só o SELECT
    expect(logger.warn).toHaveBeenCalledWith('push: falha ao entregar', expect.anything())
  })

  it('erro inesperado no banco nunca lança', async () => {
    vi.mocked(query).mockRejectedValueOnce(new Error('db fora'))

    await expect(sendPushToMember('m1', { title: 'T', body: 'B' })).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledWith('push: erro inesperado no envio', expect.anything())
  })
})
