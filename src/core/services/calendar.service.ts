import type { Event } from '@/core/types/domain'

/**
 * Geração de arquivo de calendário (.ics, RFC 5545).
 * Permite que o participante adicione o evento ao calendário do celular.
 */

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

function toUtcStamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.toISOString().replace(/[-:]/g, '').split('.')[0]}Z`
}

function foldLine(line: string): string {
  // Limite de 75 octetos por linha (RFC 5545). Linhas longas são quebradas
  // com espaço ou tabulação.
  if (line.length <= 74) return line
  const parts: string[] = []
  let current = ''
  for (const char of line) {
    if (current.length >= 74) {
      parts.push(current)
      current = ' '
    }
    current += char
  }
  parts.push(current)
  return parts.join('\r\n')
}

export interface CalendarEventInput {
  uid: string
  title: string
  description?: string
  location?: string
  startsAt: string
  endsAt?: string
  url?: string
}

/** Monta o conteúdo de um arquivo .ics com um evento. */
export function buildIcs(input: CalendarEventInput): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Militancia Conectada//Eventos//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(input.uid)}`,
    `DTSTAMP:${toUtcStamp(new Date().toISOString())}`,
    `DTSTART:${toUtcStamp(input.startsAt)}`,
    `DTEND:${toUtcStamp(input.endsAt ?? input.startsAt)}`,
    `SUMMARY:${escapeIcsText(input.title)}`,
  ]

  if (input.description) lines.push(`DESCRIPTION:${escapeIcsText(input.description)}`)
  if (input.location) lines.push(`LOCATION:${escapeIcsText(input.location)}`)
  if (input.url) lines.push(`URL:${escapeIcsText(input.url)}`)

  lines.push('END:VEVENT', 'END:VCALENDAR')

  return `${lines.map(foldLine).join('\r\n')}\r\n`
}

/** Converte um evento do domínio em um VEVENT. */
export function eventToCalendarInput(event: Event, url?: string): CalendarEventInput {
  return {
    uid: `${event.id}@militancia.lulafreire.com.br`,
    title: event.title,
    description: event.description,
    location: `${event.address} — ${event.city}/${event.state}`,
    startsAt: event.startsAt,
    ...(event.endsAt ? { endsAt: event.endsAt } : {}),
    ...(url ? { url } : {}),
  }
}

/** Nome sugerido do arquivo .ics. */
export function buildIcsFilename(event: Event): string {
  const slug = event.title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `${slug || 'evento'}.ics`
}
