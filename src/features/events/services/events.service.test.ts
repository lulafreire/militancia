import { describe, expect, it } from 'vitest'
import {
  cancelEventRsvp,
  confirmEventRsvp,
  createPublicRsvp,
  fetchEvent,
  fetchEvents,
  fetchPublicEvent,
} from './events.service'

describe('events.service — modo mock', () => {
  it('retorna a lista e o detalhe de eventos', async () => {
    const events = await fetchEvents('m1')
    const event = await fetchEvent('e1', 'm1')

    expect(events.length).toBeGreaterThan(0)
    expect(event.id).toBe('e1')
    expect(event.hasRsvp).toBe(false)
  })

  it('rejeita evento inexistente', async () => {
    await expect(fetchEvent('inexistente', 'm1')).rejects.toThrow('Evento não encontrado')
  })

  it('confirma e cancela RSVP sem duplicar a confirmação', async () => {
    const confirmed = await confirmEventRsvp('e1', 'm1')
    const repeated = await confirmEventRsvp('e1', 'm1')
    const cancelled = await cancelEventRsvp('e1', 'm1')

    expect(confirmed.hasRsvp).toBe(true)
    expect(repeated.hasRsvp).toBe(true)
    expect(cancelled.hasRsvp).toBe(false)
  })

  it('consulta evento público pelo token', async () => {
    const event = await fetchPublicEvent('pub-e1-spform2026')

    expect(event.id).toBe('e1')
    expect(event.publicToken).toBe('pub-e1-spform2026')
  })

  it('registra RSVP público com consentimento', async () => {
    const rsvp = await createPublicRsvp('pub-e1-spform2026', {
      name: 'Visitante de Teste',
      email: 'visitante.servico@example.org',
      consent: true,
    })

    expect(rsvp.eventId).toBe('e1')
    expect(rsvp.consentGivenAt).toBeTruthy()
    expect(rsvp.consentVersion).toBeTruthy()
  })
})
