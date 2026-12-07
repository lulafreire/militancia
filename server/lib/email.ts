import { getEnv } from './env.js'
import { logger } from './logger.js'

/**
 * Envio de e-mail transacional (Resend) — usado pela C2 (confirmação de RSVP).
 *
 * A API REST do Resend é chamada direto com `fetch` (sem SDK): o payload é
 * pequeno e o SDK só agregaria dependência.
 *
 * Regras (as mesmas do push, C3):
 * - **Sem `RESEND_API_KEY` no ambiente o envio fica desligado** com aviso — dev,
 *   CI e suíte de integração seguem funcionando sem nenhuma configuração.
 * - **Nunca quebra a operação principal**: falha de envio é logada e ignorada —
 *   o RSVP que originou o e-mail já foi gravado.
 */

const RESEND_ENDPOINT = 'https://api.resend.com/emails'

/** Tempo máximo esperando o Resend responder. */
const SEND_TIMEOUT_MS = 5_000

export interface EmailMessage {
  to: string
  subject: string
  html: string
}

/** Envia o e-mail; resolve sempre (falha é logada, nunca lançada). */
export async function sendEmail(mensagem: EmailMessage): Promise<void> {
  try {
    const env = getEnv()
    if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
      logger.warn('email ignorado: RESEND_API_KEY/EMAIL_FROM ausentes', { to: mensagem.to })
      return
    }

    const response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [mensagem.to],
        subject: mensagem.subject,
        html: mensagem.html,
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })

    if (!response.ok) {
      const corpo = await response.text().catch(() => '')
      logger.error('email: falha no envio', {
        to: mensagem.to,
        status: response.status,
        body: corpo.slice(0, 200),
      })
      return
    }

    logger.info('email enviado', { to: mensagem.to, subject: mensagem.subject })
  } catch (error) {
    logger.error('email: erro inesperado no envio', {
      to: mensagem.to,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

// ---------------------------------------------------------------------------
// Modelos de e-mail (C2 — confirmação de RSVP)
// ---------------------------------------------------------------------------

/** URL pública usada nos links dos e-mails quando `APP_PUBLIC_URL` não está definida. */
const APP_PUBLIC_URL_PADRAO = 'https://militancia.lulafreire.com.br'

function urlPublicaDoApp(): string {
  try {
    return getEnv().APP_PUBLIC_URL ?? APP_PUBLIC_URL_PADRAO
  } catch {
    return APP_PUBLIC_URL_PADRAO
  }
}

export interface RsvpConfirmationInput {
  to: string
  recipientName: string
  eventTitle: string
  /** ISO-8601 (ou `Date` vindo do Postgres). */
  startsAt: string | Date
  timezone?: string | null
  eventId: string
}

/** Monta o e-mail de confirmação de presença em um evento. */
export function rsvpConfirmationEmail(input: RsvpConfirmationInput): EmailMessage {
  const quando = new Date(input.startsAt).toLocaleString('pt-BR', {
    timeZone: input.timezone || 'America/Sao_Paulo',
    dateStyle: 'full',
    timeStyle: 'short',
  })
  const link = `${urlPublicaDoApp()}/eventos/${input.eventId}`

  const html = [
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a">`,
    `  <h2 style="margin:0 0 12px">Inscrição confirmada ✅</h2>`,
    `  <p style="margin:0 0 12px">Olá, ${escapeHtml(input.recipientName)}! Sua presença está confirmada:</p>`,
    `  <p style="margin:0 0 4px;font-size:18px;font-weight:bold">${escapeHtml(input.eventTitle)}</p>`,
    `  <p style="margin:0 0 16px;color:#555">${escapeHtml(quando)}</p>`,
    `  <p style="margin:0 0 20px"><a href="${link}" style="background:#1976d2;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Ver detalhes do evento</a></p>`,
    `  <p style="margin:0;color:#777;font-size:12px">Se você não esperava este e-mail, pode ignorá-lo — nenhuma ação é necessária.</p>`,
    `</div>`,
  ].join('\n')

  return { to: input.to, subject: `Inscrição confirmada: ${input.eventTitle}`, html }
}

/** Escapa o essencial para o corpo HTML (nomes/títulos vêm de input do usuário). */
function escapeHtml(texto: string): string {
  return texto
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
