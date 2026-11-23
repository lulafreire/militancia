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

    const confirmed = mockDb.toggleRsvp('e1', 'm5')
    expect(confirmed.hasRsvp).toBe(true)
    expect(mockDb.getMember('m5')!.engagementPoints).toBe(before + 5)

    const cancelled = mockDb.toggleRsvp('e1', 'm5')
    expect(cancelled.hasRsvp).toBe(false)
    expect(mockDb.getMember('m5')!.engagementPoints).toBe(before + 5)
  })

  it('registra no-show após o fim do evento, exceto para quem fez check-in', () => {
    const confirmed = mockDb.toggleRsvp('e6', 'm6')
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
    mockDb.toggleRsvp('e6', 'm7')
    mockDb.checkIn('e6', 'm7')
    const checkedIn = mockDb.getMember('m7')!.engagementPoints
    mockDb.processEndedEvents(future)
    expect(mockDb.getMember('m7')!.engagementPoints).toBe(checkedIn)
    expect(
      mockDb.getEngagementHistory('m7').filter((event) => event.type === 'no-show'),
    ).toHaveLength(0)
  })
})
