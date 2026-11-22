import type { EngagementEvent, Member } from '@/core/types/domain'

// Histórico de engajamento por militante.
// A decomposição é determinística: a soma dos eventos bate exatamente com os
// pontos iniciais definidos em membersSeed (validado por teste).
export function buildEngagementHistory(member: Member): EngagementEvent[] {
  const events: EngagementEvent[] = []
  let remaining = member.engagementPoints
  let dayOffset = 1

  const push = (type: EngagementEvent['type'], quantity = 1) => {
    const occurredAt = new Date(
      Date.now() - dayOffset * 24 * 60 * 60 * 1000 - 4 * 60 * 60 * 1000,
    ).toISOString()
    dayOffset += 1
    events.push({
      id: `eng-${member.id}-${events.length}`,
      memberId: member.id,
      type,
      occurredAt,
      quantity,
      referenceId: type === 'check-in' ? `e${(events.length % 8) + 1}` : undefined,
    })
  }

  while (remaining >= 10) {
    push('check-in')
    remaining -= 10
  }
  while (remaining >= 5) {
    push('rsvp')
    remaining -= 5
  }
  while (remaining >= 3) {
    push('post')
    remaining -= 3
  }
  while (remaining >= 1) {
    push('interaction')
    remaining -= 1
  }

  return events
}
