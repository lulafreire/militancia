import { appConfig } from '@/core/config/appConfig'

export type ShareOutcome = 'native' | 'clipboard' | 'whatsapp' | 'cancelled' | 'failed'

export interface SharePayload {
  title: string
  text: string
  url: string
}

export function buildWhatsAppShareUrl(payload: SharePayload): string {
  const message = `${payload.text} ${payload.url}`
  return `https://wa.me/?text=${encodeURIComponent(message)}`
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

// Compartilhamento com fallback progressivo:
// 1) Web Share API (mobile/navegadores compatíveis)
// 2) Área de transferência (desktop)
// 3) WhatsApp Web
export async function shareContent(payload: SharePayload): Promise<ShareOutcome> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share(payload)
      return 'native'
    } catch (error) {
      if (isAbortError(error)) return 'cancelled'
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(`${payload.text} ${payload.url}`)
      return 'clipboard'
    } catch {
      // segue para o fallback do WhatsApp
    }
  }

  if (typeof window !== 'undefined') {
    window.open(buildWhatsAppShareUrl(payload), '_blank', 'noopener,noreferrer')
    return 'whatsapp'
  }

  return 'failed'
}

export function buildPublicEventUrl(publicToken: string): string {
  if (typeof window === 'undefined') return `/eventos/${publicToken}/publico`
  return `${window.location.origin}/eventos/${publicToken}/publico`
}

export function buildEventSharePayload(eventTitle: string, publicToken: string): SharePayload {
  return {
    title: `${eventTitle} — ${appConfig.partyName}`,
    text: `Participe do evento "${eventTitle}" com a militância!`,
    url: buildPublicEventUrl(publicToken),
  }
}
