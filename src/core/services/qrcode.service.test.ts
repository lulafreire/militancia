import { describe, expect, it } from 'vitest'
import { buildCheckInUrl, generateQrCodeDataUrl } from './qrcode.service'

describe('qrcode.service', () => {
  it('gera um data URL PNG', async () => {
    const dataUrl = await generateQrCodeDataUrl('CHK0001')

    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true)
    expect(dataUrl.length).toBeGreaterThan(100)
  })

  it('aceita customizar tamanho, margem e cores', async () => {
    const dataUrl = await generateQrCodeDataUrl('CHK0001', {
      size: 120,
      margin: 2,
      errorCorrectionLevel: 'H',
      dark: '#000000',
      light: '#eeeeee',
    })

    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true)
  })

  it('monta a URL de check-in com código e evento', () => {
    const url = buildCheckInUrl('https://militancia.lulafreire.com.br', 'e1', 'CHK0001')

    expect(url).toBe('https://militancia.lulafreire.com.br/eventos/e1?code=CHK0001&event=e1')
  })

  it('codifica caracteres especiais na URL de check-in', () => {
    const url = buildCheckInUrl('https://exemplo.org', 'e 1', 'A&B')

    expect(url).toContain('code=A%26B')
    expect(url).toContain('event=e+1')
  })
})
