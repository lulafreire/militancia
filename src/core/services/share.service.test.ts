import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildWhatsAppShareUrl,
  shareContent,
  type SharePayload,
} from '@/core/services/share.service'

const payload: SharePayload = {
  title: 'Evento',
  text: 'Participe do evento',
  url: 'https://militancia.lulafreire.com.br/eventos/abc/publico',
}

function setNavigatorProperty(key: string, value: unknown) {
  Object.defineProperty(navigator, key, { value, configurable: true })
}

afterEach(() => {
  vi.restoreAllMocks()
  setNavigatorProperty('share', undefined)
  setNavigatorProperty('clipboard', undefined)
})

describe('shareContent', () => {
  it('usa a Web Share API quando disponível', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    setNavigatorProperty('share', share)

    const outcome = await shareContent(payload)

    expect(outcome).toBe('native')
    expect(share).toHaveBeenCalledWith(payload)
  })

  it('retorna "cancelled" quando o usuário cancela', async () => {
    const abortError = Object.assign(new Error('cancelled'), { name: 'AbortError' })
    const share = vi.fn().mockRejectedValue(abortError)
    setNavigatorProperty('share', share)

    await expect(shareContent(payload)).resolves.toBe('cancelled')
  })

  it('cai para a área de transferência quando não há Web Share', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    setNavigatorProperty('clipboard', { writeText })

    const outcome = await shareContent(payload)

    expect(outcome).toBe('clipboard')
    expect(writeText).toHaveBeenCalledWith(`${payload.text} ${payload.url}`)
  })

  it('cai para o WhatsApp quando não há clipboard', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)

    const outcome = await shareContent(payload)

    expect(outcome).toBe('whatsapp')
    expect(open).toHaveBeenCalledTimes(1)
    expect(open.mock.calls[0]?.[0]).toContain('https://wa.me/?text=')
  })
})

describe('buildWhatsAppShareUrl', () => {
  it('codifica texto e URL', () => {
    const url = buildWhatsAppShareUrl(payload)
    expect(url).toContain(encodeURIComponent(payload.text))
    expect(url).toContain(encodeURIComponent(payload.url))
  })
})
