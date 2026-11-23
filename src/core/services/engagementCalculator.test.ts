import { describe, expect, it } from 'vitest'
import {
  computeEngagementPoints,
  countDailyInteractions,
  DAILY_INTERACTION_CAP,
  getEngagementLevel,
  hasDailyInteractionQuota,
} from '@/core/services/engagementCalculator'
import type { EngagementEvent } from '@/core/types/domain'

let sequence = 0

function event(
  type: EngagementEvent['type'],
  occurredAt = '2026-11-01T12:00:00.000Z',
  quantity?: number,
): EngagementEvent {
  sequence += 1
  return { id: `e${sequence}`, memberId: 'm1', type, occurredAt, quantity }
}

describe('computeEngagementPoints', () => {
  it('soma as pontuações por tipo de evento', () => {
    const points = computeEngagementPoints([
      event('check-in'),
      event('rsvp'),
      event('post'),
      event('interaction'),
    ])
    expect(points).toBe(10 + 5 + 3 + 1)
  })

  it('aplica multiplicador de quantidade', () => {
    expect(computeEngagementPoints([event('check-in', undefined, 3)])).toBe(30)
  })

  it('desconta no-show', () => {
    expect(computeEngagementPoints([event('check-in'), event('check-in'), event('no-show')])).toBe(
      15,
    )
  })

  it('não deixa a pontuação ficar negativa', () => {
    expect(computeEngagementPoints([event('no-show'), event('no-show'), event('no-show')])).toBe(0)
  })

  it('limita interações a 10 pontos por dia', () => {
    const sameDay = Array.from({ length: 25 }, () => event('interaction'))
    expect(computeEngagementPoints(sameDay)).toBe(DAILY_INTERACTION_CAP)
  })

  it('soma interações em dias diferentes', () => {
    const points = computeEngagementPoints([
      event('interaction', '2026-11-01T10:00:00.000Z'),
      event('interaction', '2026-11-01T18:00:00.000Z'),
      event('interaction', '2026-11-02T10:00:00.000Z'),
    ])
    expect(points).toBe(3)
  })

  it('ignora eventos com data inválida', () => {
    expect(computeEngagementPoints([event('check-in', 'data-invalida')])).toBe(0)
  })
})

describe('controle diário de interações', () => {
  it('conta apenas interações do mesmo dia, respeitando quantidade', () => {
    const events = [
      event('interaction', '2026-11-01T10:00:00.000Z', 3),
      event('interaction', '2026-11-01T18:00:00.000Z', 4),
      event('interaction', '2026-11-02T10:00:00.000Z', 5),
    ]
    expect(countDailyInteractions(events, '2026-11-01T20:00:00.000Z')).toBe(7)
  })

  it('libera quota enquanto a contagem está abaixo do teto', () => {
    const sameDay = Array.from({ length: DAILY_INTERACTION_CAP }, () =>
      event('interaction', '2026-11-01T10:00:00.000Z'),
    )
    expect(hasDailyInteractionQuota(sameDay.slice(0, -1), '2026-11-01T12:00:00.000Z')).toBe(true)
    expect(hasDailyInteractionQuota(sameDay, '2026-11-01T12:00:00.000Z')).toBe(false)
  })

  it('não conta eventos com data inválida na quota diária', () => {
    expect(countDailyInteractions([event('interaction', 'data-invalida')], '2026-11-01')).toBe(0)
  })
})

describe('getEngagementLevel', () => {
  it.each([
    [0, 'bronze'],
    [99, 'bronze'],
    [100, 'prata'],
    [249, 'prata'],
    [250, 'ouro'],
    [499, 'ouro'],
    [500, 'platina'],
    [999, 'platina'],
    [1000, 'lider'],
    [5000, 'lider'],
  ])('%i pontos → nível %s', (points, level) => {
    expect(getEngagementLevel(points).id).toBe(level)
  })

  it('calcula progresso até o próximo nível', () => {
    const level = getEngagementLevel(50)
    expect(level.progressToNext).toBe(50)
    expect(level.nextLevel).toEqual({ label: 'Prata', minPoints: 100 })
  })

  it('nível máximo não tem próximo nível', () => {
    const level = getEngagementLevel(1200)
    expect(level.nextLevel).toBeNull()
    expect(level.progressToNext).toBe(100)
  })
})
