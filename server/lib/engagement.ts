import type { EngagementEvent, EngagementLevel, EngagementLevelInfo } from '../../src/core/types/domain.js'

// Regra de pontuação de engajamento.
// Fonte da verdade: o backend aplica as mesmas regras que o mock do front.
export const ENGAGEMENT_POINTS = {
  'check-in': 10,
  rsvp: 5,
  post: 3,
  interaction: 1,
  'no-show': -5,
} as const satisfies Record<string, number>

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

/** Chave de dia (YYYY-MM-DD) para aplicar o teto diário de interações. */
function dayKey(occurredAt: string): string {
  const parsed = new Date(occurredAt)
  if (Number.isNaN(parsed.getTime())) return 'invalid'
  return parsed.toISOString().slice(0, 10)
}

/** Quantidade de pontos de interação já usados em um dia. */
export function countDailyInteractions(
  events: EngagementEvent[],
  occurredAt: string,
): number {
  const day = dayKey(occurredAt)
  if (day === 'invalid') return 0

  return events.reduce((total, event) => {
    if (event.type !== 'interaction' || dayKey(event.occurredAt) !== day) return total
    return total + (event.quantity ?? 1)
  }, 0)
}

/** Indica se ainda cabe uma interação no dia (antes de gravar o evento). */
export function hasDailyInteractionQuota(events: EngagementEvent[], occurredAt: string): boolean {
  return countDailyInteractions(events, occurredAt) < DAILY_INTERACTION_CAP
}

/**
 * Calcula a pontuação total a partir dos eventos, aplicando o teto diário de
 * interações. O total nunca é negativo.
 */
export function computeEngagementPoints(events: EngagementEvent[]): number {
  let total = 0
  const interactionsUsedByDay = new Map<string, number>()

  for (const event of events) {
    const quantity = event.quantity ?? 1
    if (Number.isNaN(new Date(event.occurredAt).getTime())) continue

    const points = ENGAGEMENT_POINTS[event.type as keyof typeof ENGAGEMENT_POINTS]

    switch (event.type) {
      case 'check-in':
      case 'rsvp':
      case 'post': {
        total += points * quantity
        break
      }
      case 'no-show': {
        total += points * quantity
        break
      }
      case 'interaction': {
        const day = dayKey(event.occurredAt)
        const used = interactionsUsedByDay.get(day) ?? 0
        const allowed = Math.min(quantity, Math.max(0, DAILY_INTERACTION_CAP - used))
        interactionsUsedByDay.set(day, used + allowed)
        total += points * allowed
        break
      }
      default: {
        const exhaustiveCheck: never = event.type as never
        void exhaustiveCheck
      }
    }
  }

  return Math.max(0, total)
}

/**
 * Devolve o nível de engajamento, próximo nível e percentual de progresso.
 */
export function getEngagementLevel(points: number): EngagementLevelInfo {
  const safePoints = Math.max(0, points)
  let current = ENGAGEMENT_LEVELS[0]
  let next: (typeof ENGAGEMENT_LEVELS)[number] | undefined
  for (const level of ENGAGEMENT_LEVELS) {
    if (safePoints >= level.minPoints) {
      current = level
    } else if (!next) {
      next = level
    }
  }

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
