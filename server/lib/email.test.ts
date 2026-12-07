// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rsvpConfirmationEmail, sendEmail } from './email.js'
import { logger } from './logger.js'

const ENV_COM_RESEND = {
  NODE_ENV: 'test' as const,
  LOG_LEVEL: 'error' as const,
  DATABASE_URL: 'postgresql://u:p@host/db?sslmode=verify-full',
  RESEND_API_KEY: 're_test_1234567890abcdef',
  EMAIL_FROM: 'contato@lulafreire.com.br',
  SESSION_SECRET: 'teste-de-sessao-com-mais-de-32-caracteres',
}

vi.mock('./env.js', () => ({
  parseEnv: vi.fn(() => ({ ok: true, env: ENV_COM_RESEND })),
  getEnv: vi.fn(() => ENV_COM_RESEND),
}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: true, json: async () => ({ id: 'e1' }) }),
  )
  vi.spyOn(logger, 'warn').mockImplementation(() => {})
  vi.spyOn(logger, 'error').mockImplementation(() => {})
  vi.spyOn(logger, 'info').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('sendEmail (C2.2)', () => {
  it('chama o Resend com Bearer, remetente e destinatário', async () => {
    await sendEmail({ to: 'ana@exemplo.com', subject: 'Assunto', html: '<p>Olá</p>' })

    const [url, init] = vi.mocked(fetch).mock.calls[0]
    expect(String(url)).toBe('https://api.resend.com/emails')
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: 'Bearer re_test_1234567890abcdef',
    })
    const corpo = JSON.parse((init as RequestInit).body as string)
    expect(corpo.from).toBe('contato@lulafreire.com.br')
    expect(corpo.to).toEqual(['ana@exemplo.com'])
    expect(corpo.subject).toBe('Assunto')
  })

  it('é no-op com aviso quando RESEND_API_KEY/EMAIL_FROM não estão no ambiente', async () => {
    const { getEnv } = await import('./env.js')
    vi.mocked(getEnv).mockReturnValueOnce({ ...ENV_COM_RESEND, RESEND_API_KEY: undefined })

    await sendEmail({ to: 'ana@exemplo.com', subject: 'Assunto', html: '<p>Olá</p>' })

    expect(fetch).not.toHaveBeenCalled()
    expect(logger.warn).toHaveBeenCalledWith(
      'email ignorado: RESEND_API_KEY/EMAIL_FROM ausentes',
      expect.anything(),
    )
  })

  it('falha do Resend é logada e não lança', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 422, text: async () => '{"message":"erro"}' }),
    )

    await expect(
      sendEmail({ to: 'ana@exemplo.com', subject: 'Assunto', html: '<p>Olá</p>' }),
    ).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledWith('email: falha no envio', expect.anything())
  })

  it('erro de rede não lança', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('rede fora')))

    await expect(
      sendEmail({ to: 'ana@exemplo.com', subject: 'Assunto', html: '<p>Olá</p>' }),
    ).resolves.toBeUndefined()
  })
})

describe('rsvpConfirmationEmail (C2.2)', () => {
  it('monta assunto, corpo com evento e link público, escapando HTML do input', () => {
    const mensagem = rsvpConfirmationEmail({
      to: 'bruno@exemplo.com',
      recipientName: 'Bruno <&>',
      eventTitle: 'Assembleia <Geral>',
      startsAt: new Date('2026-12-20T18:00:00Z'),
      timezone: 'America/Sao_Paulo',
      eventId: 'e1',
    })

    expect(mensagem.to).toBe('bruno@exemplo.com')
    expect(mensagem.subject).toBe('Inscrição confirmada: Assembleia <Geral>')
    expect(mensagem.html).toContain('Bruno &lt;&amp;&gt;')
    expect(mensagem.html).toContain('Assembleia &lt;Geral&gt;')
    expect(mensagem.html).toContain('https://militancia.lulafreire.com.br/eventos/e1')
    // 15:00 no horário de Brasília (UTC-3).
    expect(mensagem.html).toContain('15:00')
  })
})
