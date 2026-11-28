/**
 * Geração de QR code (P1-02).
 *
 * A biblioteca `qrcode` é carregada sob demanda para não entrar no bundle
 * inicial — o QR só é necessário na tela de check-in.
 */

export interface QrCodeOptions {
  size?: number
  margin?: number
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H'
  dark?: string
  light?: string
}

export async function generateQrCodeDataUrl(text: string, options: QrCodeOptions = {}): Promise<string> {
  const QRCode = await import('qrcode')
  return QRCode.toDataURL(text, {
    width: options.size ?? 240,
    margin: options.margin ?? 1,
    errorCorrectionLevel: options.errorCorrectionLevel ?? 'M',
    color: {
      dark: options.dark ?? '#1b1b1b',
      light: options.light ?? '#ffffff',
    },
  })
}

/** URL de check-in exibida no QR code do evento. */
export function buildCheckInUrl(origin: string, eventId: string, code: string): string {
  const params = new URLSearchParams({ code, event: eventId })
  return `${origin}/eventos/${eventId}?${params.toString()}`
}
