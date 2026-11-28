import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { QrCode } from './QrCode'

const generateQrCodeDataUrl = vi.hoisted(() => vi.fn())

vi.mock('@/core/services/qrcode.service', () => ({ generateQrCodeDataUrl }))

describe('QrCode', () => {
  beforeEach(() => {
    generateQrCodeDataUrl.mockReset()
  })

  afterEach(() => {
    cleanup()
  })

  it('mostra o carregamento enquanto o QR code é gerado', () => {
    generateQrCodeDataUrl.mockReturnValue(new Promise(() => undefined))

    render(<QrCode value="https://app.test/eventos/1?code=ABC" />)

    expect(screen.getByRole('progressbar', { name: 'Carregando…' })).toBeInTheDocument()
    expect(screen.queryByTestId('qr-code')).not.toBeInTheDocument()
  })

  it('exibe o QR code gerado com o texto alternativo padrão', async () => {
    generateQrCodeDataUrl.mockResolvedValue('data:image/png;base64,QUJD')

    render(<QrCode value="https://app.test/eventos/1?code=ABC" />)

    const image = await screen.findByTestId('qr-code')
    expect(image).toHaveAttribute('src', 'data:image/png;base64,QUJD')
    expect(image).toHaveAttribute('alt', 'Check-in por QR code')
    expect(generateQrCodeDataUrl).toHaveBeenCalledWith('https://app.test/eventos/1?code=ABC', {
      size: 240,
    })
  })

  it('usa o rótulo informado como texto alternativo e legenda', async () => {
    generateQrCodeDataUrl.mockResolvedValue('data:image/png;base64,QUJD')

    render(<QrCode value="ABC" size={120} label="Código do evento: ABC" />)

    const image = await screen.findByTestId('qr-code')
    expect(image).toHaveAttribute('alt', 'Código do evento: ABC')
    expect(screen.getByText('Código do evento: ABC')).toBeInTheDocument()
    expect(generateQrCodeDataUrl).toHaveBeenCalledWith('ABC', { size: 120 })
  })

  it('mostra mensagem de erro quando a geração falha', async () => {
    generateQrCodeDataUrl.mockRejectedValue(new Error('falha'))

    render(<QrCode value="ABC" />)

    expect(await screen.findByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
    expect(screen.queryByTestId('qr-code')).not.toBeInTheDocument()
  })
})
