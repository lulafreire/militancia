import type { Event } from '@/core/types/domain'

// Janela de check-in: abre 1h antes do início e fecha no fim do evento.
// Sem data de encerramento, o evento vale 3h a partir do início.
export const CHECK_IN_OPENS_BEFORE_MS = 60 * 60 * 1000
export const CHECK_IN_CLOSES_AFTER_MS = 3 * 60 * 60 * 1000

export interface CheckInWindow {
  opensAt: number
  closesAt: number
}

export function getCheckInWindow(event: Pick<Event, 'startsAt' | 'endsAt'>): CheckInWindow {
  const startsAt = new Date(event.startsAt).getTime()
  const endsAt = event.endsAt
    ? new Date(event.endsAt).getTime()
    : startsAt + CHECK_IN_CLOSES_AFTER_MS

  // Datas inválidas mantêm a janela fechada (comparações com NaN são falsas).
  return {
    opensAt: startsAt - CHECK_IN_OPENS_BEFORE_MS,
    closesAt: Math.max(endsAt, startsAt),
  }
}

export function isCheckInOpen(
  event: Pick<Event, 'startsAt' | 'endsAt'>,
  now: Date = new Date(),
): boolean {
  const { opensAt, closesAt } = getCheckInWindow(event)
  const time = now.getTime()
  return time >= opensAt && time <= closesAt
}
