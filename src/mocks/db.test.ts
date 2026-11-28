import { describe, expect, it } from 'vitest'
import { DAILY_INTERACTION_CAP } from '@/core/services/engagementCalculator'
import { mockDb } from '@/mocks/db'

function engagementDay(isoDate: string): string {
  return new Date(isoDate).toISOString().slice(0, 10)
}

function countTodayInteractions(memberId: string): number {
  const today = new Date().toISOString().slice(0, 10)
  return mockDb
    .getEngagementHistory(memberId)
    .filter((event) => event.type === 'interaction' && engagementDay(event.occurredAt) === today)
    .length
}

describe('mockDb — regras de engajamento', () => {
  it('curtir registra interação e descurtir não estorna pontos', () => {
    const before = mockDb.getMember('m1')!.engagementPoints
    const post = mockDb.listPosts('m1').find((item) => item.authorId !== 'm1')!

    const liked = mockDb.toggleLike(post.id, 'm1')
    expect(liked.likedByMe).toBe(true)
    expect(mockDb.getMember('m1')!.engagementPoints).toBe(before + 1)

    const unliked = mockDb.toggleLike(post.id, 'm1')
    expect(unliked.likedByMe).toBe(false)
    expect(mockDb.getMember('m1')!.engagementPoints).toBe(before + 1)
  })

  it('comentar registra interação', () => {
    const before = mockDb.getMember('m3')!.engagementPoints
    mockDb.addComment('p1', 'm3', 'Comentário de teste')
    expect(mockDb.getMember('m3')!.engagementPoints).toBe(before + 1)
  })

  it('teto diário de interações é aplicado no registro', () => {
    const before = mockDb.getMember('m4')!.engagementPoints
    const beforeCount = countTodayInteractions('m4')
    expect(beforeCount).toBe(0)

    for (let index = 0; index < 15; index += 1) {
      mockDb.addComment('p1', 'm4', `Comentário ${index}`)
    }

    expect(countTodayInteractions('m4')).toBe(DAILY_INTERACTION_CAP)
    expect(mockDb.getMember('m4')!.engagementPoints).toBe(
      before + (DAILY_INTERACTION_CAP - beforeCount),
    )
  })

  it('cancelar RSVP não estorna pontos', () => {
    const before = mockDb.getMember('m5')!.engagementPoints

    const confirmed = mockDb.confirmRsvp('e1', 'm5')
    expect(confirmed.hasRsvp).toBe(true)
    expect(mockDb.getMember('m5')!.engagementPoints).toBe(before + 5)

    const repeated = mockDb.confirmRsvp('e1', 'm5')
    expect(repeated.hasRsvp).toBe(true)
    expect(mockDb.getMember('m5')!.engagementPoints).toBe(before + 5)

    const cancelled = mockDb.cancelRsvp('e1', 'm5')
    expect(cancelled.hasRsvp).toBe(false)
    expect(mockDb.getMember('m5')!.engagementPoints).toBe(before + 5)
  })

  it('registra no-show após o fim do evento, exceto para quem fez check-in', () => {
    const confirmed = mockDb.confirmRsvp('e6', 'm6')
    expect(confirmed.hasRsvp).toBe(true)
    const afterRsvp = mockDb.getMember('m6')!.engagementPoints

    const future = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000)
    mockDb.processEndedEvents(future)

    const afterNoShow = mockDb.getMember('m6')!.engagementPoints
    expect(afterNoShow).toBe(afterRsvp - 5)
    expect(
      mockDb.getEngagementHistory('m6').filter((event) => event.type === 'no-show'),
    ).toHaveLength(1)

    // Processar de novo não duplica a penalidade.
    mockDb.processEndedEvents(future)
    expect(
      mockDb.getEngagementHistory('m6').filter((event) => event.type === 'no-show'),
    ).toHaveLength(1)
    expect(mockDb.getMember('m6')!.engagementPoints).toBe(afterNoShow)

    // Quem fez check-in não leva no-show.
    const event = mockDb.getEvent('e6', 'm7')!
    const duringEvent = new Date(new Date(event.startsAt).getTime() + 60 * 60 * 1000)
    mockDb.confirmRsvp('e6', 'm7')
    mockDb.checkIn('e6', 'm7', duringEvent)
    const checkedIn = mockDb.getMember('m7')!.engagementPoints
    mockDb.processEndedEvents(future)
    expect(mockDb.getMember('m7')!.engagementPoints).toBe(checkedIn)
    expect(
      mockDb.getEngagementHistory('m7').filter((event) => event.type === 'no-show'),
    ).toHaveLength(0)
  })

  it('check-in exige RSVP confirmado e respeita a janela do evento', () => {
    // Sem RSVP confirmado.
    expect(() => mockDb.checkIn('e1', 'm8')).toThrow('Confirme sua presença')

    // RSVP feito, mas o evento ainda não começou.
    mockDb.confirmRsvp('e2', 'm9')
    expect(() => mockDb.checkIn('e2', 'm9')).toThrow('ainda não está disponível')
    mockDb.cancelRsvp('e2', 'm9') // cancela para não deixar RSVP órfão

    // Durante o evento: check-in liberado e idempotente.
    const event = mockDb.getEvent('e3', 'm10')!
    mockDb.confirmRsvp('e3', 'm10')
    const duringEvent = new Date(new Date(event.startsAt).getTime() + 60 * 60 * 1000)
    expect(mockDb.checkIn('e3', 'm10', duringEvent).checkedIn).toBe(true)
    expect(mockDb.checkIn('e3', 'm10', duringEvent).checkedIn).toBe(true)

    // Depois do prazo: rejeitado.
    const late = new Date(new Date(event.startsAt).getTime() + 6 * 60 * 60 * 1000)
    mockDb.confirmRsvp('e3', 'm11')
    expect(() => mockDb.checkIn('e3', 'm11', late)).toThrow('prazo de check-in terminou')
    mockDb.cancelRsvp('e3', 'm11') // cancela
  })

  it('não aplica no-show antes do fim da janela de check-in de evento sem endsAt', () => {
    const event = mockDb.getEvent('e6', 'm20')!
    const startsAt = new Date(event.startsAt).getTime()
    const duringEvent = new Date(startsAt + 60 * 60 * 1000)
    const afterWindow = new Date(startsAt + 4 * 60 * 60 * 1000)

    mockDb.confirmRsvp('e6', 'm20')
    mockDb.processEndedEvents(duringEvent)
    expect(
      mockDb.getEngagementHistory('m20').filter((event) => event.type === 'no-show'),
    ).toHaveLength(0)

    mockDb.checkIn('e6', 'm20', duringEvent)
    mockDb.processEndedEvents(afterWindow)
    expect(
      mockDb.getEngagementHistory('m20').filter((event) => event.type === 'no-show'),
    ).toHaveLength(0)
  })

  it('RSVP público registra consentimento e bloqueia e-mail duplicado', () => {
    const input = { name: 'Visitante Teste', email: 'dup@example.org', consent: true }

    const first = mockDb.addPublicRsvp('e2', input)
    expect(first.email).toBe('dup@example.org')
    expect(first.consentVersion).toBe('2026-11-01')
    expect(first.consentGivenAt).toBeTruthy()

    // Mesmo e-mail no mesmo evento é bloqueado.
    expect(() => mockDb.addPublicRsvp('e2', { ...input, name: 'Outro Nome' })).toThrow(
      'já está confirmado',
    )

    // Sem consentimento não confirma.
    expect(() => mockDb.addPublicRsvp('e4', { ...input, consent: false })).toThrow(
      'política de privacidade',
    )

    // O mesmo e-mail pode confirmar em outro evento.
    const other = mockDb.addPublicRsvp('e5', input)
    expect(other.eventId).toBe('e5')
  })
})
