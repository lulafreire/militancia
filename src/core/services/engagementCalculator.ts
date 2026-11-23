import type { EngagementEvent, EngagementLevel, EngagementLevelInfo } from '@/core/types/domain'

// Regra de pontuação de engajamento (documentada no README):
// +10 check-in | +5 RSVP | +3 post | +1 interação | -5 no-show
export const ENGAGEMENT_POINTS = {
  'check-in': 10,
  rsvp: 5,
  post: 3,
  interaction: 1,
  'no-show': -5,
} as const

// Interações sociais rendem no máximo +10 pontos por dia.
export const DAILY_INTERACTION_CAP = 10

export const ENGAGEMENT_LEVELS: ReadonlyArray<{
  id: EngagementLevel
  label: string
  minPoints: number
  color: string
}> = [
  { id: 'bronze', label: 'Bronze', minPoints: 0, color: '#A1887F' },
  { id: 'prata', label: 'Prata', minPoints: 100, color: '#90A4AE' },
  { id: 'ouro', label: 'Ouro', minPoints: 250, color: '#F9A825' },
  { id: 'platina', label: 'Platina', minPoints: 500, color: '#78909C' },
  { id: 'lider', label: 'Líder', minPoints: 1000, color: '#C62828' },
]

function dayKey(occurredAt: string): string {
  const parsed = new Date(occurredAt)
  if (Number.isNaN(parsed.getTime())) {
    // Eventos com data inválida não pontuam.
    return 'invalid'
  }
  return parsed.toISOString().slice(0, 10)
}

// Quantidade de pontos de interação já usados em um dia (para aplicar o teto no registro).
export function countDailyInteractions(events: EngagementEvent[], occurredAt: string): number {
  const day = dayKey(occurredAt)
  if (day === 'invalid') return 0

  return events.reduce((total, event) => {
    if (event.type !== 'interaction' || dayKey(event.occurredAt) !== day) return total
    return total + (event.quantity ?? 1)
  }, 0)
}

// Indica se ainda cabe uma interação no dia (usado antes de gravar o evento).
export function hasDailyInteractionQuota(events: EngagementEvent[], occurredAt: string): boolean {
  return countDailyInteractions(events, occurredAt) < DAILY_INTERACTION_CAP
}

// Calcula a pontuação total a partir dos eventos, aplicando o teto diário de interações.
export function computeEngagementPoints(events: EngagementEvent[]): number {
  let total = 0
  const interactionsUsedByDay = new Map<string, number>()

  for (const event of events) {
    const quantity = event.quantity ?? 1
    if (Number.isNaN(new Date(event.occurredAt).getTime())) {
      continue
    }

    switch (event.type) {
      case 'check-in':
      case 'rsvp':
      case 'post': {
        total += ENGAGEMENT_POINTS[event.type] * quantity
        break
      }
      case 'no-show': {
        total += ENGAGEMENT_POINTS['no-show'] * quantity
        break
      }
      case 'interaction': {
        const day = dayKey(event.occurredAt)
        const used = interactionsUsedByDay.get(day) ?? 0
        const allowed = Math.min(quantity, Math.max(0, DAILY_INTERACTION_CAP - used))
        interactionsUsedByDay.set(day, used + allowed)
        total += ENGAGEMENT_POINTS.interaction * allowed
        break
      }
      default: {
        const exhaustiveCheck: never = event.type
        void exhaustiveCheck
      }
    }
  }

  return Math.max(0, total)
}

export function getEngagementLevel(points: number): EngagementLevelInfo {
  const safePoints = Math.max(0, points)
  let current = ENGAGEMENT_LEVELS[0]
  for (const level of ENGAGEMENT_LEVELS) {
    if (safePoints >= level.minPoints) {
      current = level
    }
  }

  const next = ENGAGEMENT_LEVELS.find((level) => level.minPoints > safePoints)
  const progressToNext = next
    ? Math.round(((safePoints - current.minPoints) / (next.minPoints - current.minPoints)) * 100)
    : 100

  return {
    id: current.id,
    label: current.label,
    minPoints: current.minPoints,
    color: current.color,
    nextLevel: next ? { label: next.label, minPoints: next.minPoints } : null,
    progressToNext: Math.min(100, Math.max(0, progressToNext)),
  }
}
