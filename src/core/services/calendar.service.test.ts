import { describe, expect, it } from 'vitest'
import { buildIcs, buildIcsFilename, eventToCalendarInput } from './calendar.service'
import type { Event } from '@/core/types/domain'

const event: Event = {
  id: 'e1',
  title: 'Plenária Estadual; Formação Política',
  description: 'Encontro de militantes.\nTrazer material.',
  address: 'Sede do partido — Rua das Palmeiras, 120',
  city: 'São Paulo',
  state: 'SP',
  lat: -23.5412,
  lng: -46.6421,
  startsAt: '2026-12-04T19:00:00.000Z',
  endsAt: '2026-12-04T22:00:00.000Z',
  createdAt: '2026-11-28T12:00:00.000Z',
  updatedAt: '2026-11-28T12:00:00.000Z',
  capacity: 120,
  rsvpCount: 63,

  waitlistCount: 0,

  hasWaitlist: false,
  publicToken: 'pub-e1-spform2026',
  checkedIn: false,
  hasRsvp: false,
  category: 'assembleia',
  timezone: 'America/Sao_Paulo',
  status: 'scheduled',
  checkInCode: 'CHK0001',
}

describe('calendar.service', () => {
  it('gera um VCALENDAR válido com o evento', () => {
    const ics = buildIcs({
      uid: 'e1@militancia.lulafreire.com.br',
      title: 'Plenária',
      startsAt: event.startsAt,
      endsAt: event.endsAt,
    })

    expect(ics.startsWith('BEGIN:VCALENDAR')).toBe(true)
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true)
    expect(ics).toContain('VERSION:2.0')
    expect(ics).toContain('BEGIN:VEVENT')
    expect(ics).toContain('DTSTART:20261204T190000Z')
    expect(ics).toContain('DTEND:20261204T220000Z')
    expect(ics).toContain('UID:e1@militancia.lulafreire.com.br')
    expect(ics).toContain('SUMMARY:Plenária')
  })

  it('usa o início como fim quando não há horário de encerramento', () => {
    const ics = buildIcs({
      uid: 'e1',
      title: 'Evento',
      startsAt: '2026-12-04T19:00:00.000Z',
    })

    expect(ics).toContain('DTSTART:20261204T190000Z')
    expect(ics).toContain('DTEND:20261204T190000Z')
  })

  it('escapa vírgulas, ponto e vírgula, barras e quebras de linha', () => {
    const ics = buildIcs({
      uid: 'e1',
      title: 'Ação;anguito,-radical',
      description: 'Linha 1\nLinha 2',
      startsAt: '2026-12-04T19:00:00.000Z',
    })

    expect(ics).toContain('SUMMARY:Ação\\;anguito\\,-radical')
    expect(ics).toContain('DESCRIPTION:Linha 1\\nLinha 2')
  })

  it('omite campos opcionais vazios', () => {
    const ics = buildIcs({ uid: 'e1', title: 'Evento', startsAt: event.startsAt })

    expect(ics).not.toContain('DESCRIPTION:')
    expect(ics).not.toContain('LOCATION:')
    expect(ics).not.toContain('URL:')
  })

  it('quebra linhas longas em 75 octetos', () => {
    const ics = buildIcs({
      uid: 'e1',
      title: 'T'.repeat(200),
      startsAt: event.startsAt,
    })

    for (const line of ics.split('\r\n')) {
      expect(line.length).toBeLessThanOrEqual(75)
    }
    expect(ics).toContain('\r\n ')
  })

  it('converte o evento do domínio em um VEVENT', () => {
    const input = eventToCalendarInput(event, 'https://militancia.lulafreire.com.br/eventos/e1')

    expect(input.uid).toBe('e1@militancia.lulafreire.com.br')
    expect(input.title).toBe(event.title)
    expect(input.location).toBe('Sede do partido — Rua das Palmeiras, 120 — São Paulo/SP')
    expect(input.startsAt).toBe(event.startsAt)
    expect(input.endsAt).toBe(event.endsAt)
    expect(input.url).toBe('https://militancia.lulafreire.com.br/eventos/e1')
  })

  it('gera um nome de arquivo slugificado', () => {
    expect(buildIcsFilename(event)).toBe('plenaria-estadual-formacao-politica.ics')
    expect(buildIcsFilename({ ...event, title: '   ' })).toBe('evento.ics')
  })
})
