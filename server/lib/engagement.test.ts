// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  ENGAGEMENT_POINTS,
  countDailyInteractions,
  hasDailyInteractionQuota,
  computeEngagementPoints,
  getEngagementLevel,
} from './engagement.js'

const today = new Date().toISOString().slice(0, 10)
const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

function event(
  type: 'check-in' | 'rsvp' | 'post' | 'interaction' | 'no-show',
  occurredAt: string,
  quantity = 1,
) {
  return {
    id: `eng-${type}-${occurredAt}-${quantity}`,
    memberId: 'm1',
    type,
    occurredAt,
    quantity,
    referenceId: undefined,
  }
}

describe('camada de engajamento', () => {
  describe('ENGAGEMENT_POINTS', () => {
    it('define os valores corretos por tipo', () => {
      expect(ENGAGEMENT_POINTS['check-in']).toBe(10)
      expect(ENGAGEMENT_POINTS.rsvp).toBe(5)
      expect(ENGAGEMENT_POINTS.post).toBe(3)
      expect(ENGAGEMENT_POINTS.interaction).toBe(1)
      expect(ENGAGEMENT_POINTS['no-show']).toBe(-5)
    })
  })

  describe('countDailyInteractions', () => {
    it('conta interações no mesmo dia', () => {
      const events = [
        event('interaction', `${today}T10:00:00Z`),
        event('interaction', `${today}T11:00:00Z`, 3),
        event('interaction', `${yesterday}T10:00:00Z`),
      ]
      expect(countDailyInteractions(events, `${today}T12:00:00Z`)).toBe(4)
    })

    it('não conta interações de outros tipos', () => {
      const events = [event('check-in', `${today}T10:00:00Z`)]
      expect(countDailyInteractions(events, `${today}T11:00:00Z`)).toBe(0)
    })
  })

  describe('hasDailyInteractionQuota', () => {
    it('retorna true quando ainda há quota', () => {
      const events = [event('interaction', `${today}T10:00:00Z`, 3)]
      expect(hasDailyInteractionQuota(events, `${today}T11:00:00Z`)).toBe(true)
    })

    it('retorna false quando a quota está esgotada', () => {
      const events = [event('interaction', `${today}T10:00:00Z`, 10)]
      expect(hasDailyInteractionQuota(events, `${today}T11:00:00Z`)).toBe(false)
    })
  })

  describe('computeEngagementPoints', () => {
    it('soma pontos de check-in, RSVP e post', () => {
      const events = [
        event('check-in', `${today}T10:00:00Z`),
        event('rsvp', `${today}T11:00:00Z`),
        event('post', `${today}T12:00:00Z`),
      ]
      expect(computeEngagementPoints(events)).toBe(18) // 10 + 5 + 3
    })

    it('aplica no-show como negativo', () => {
      const events = [
        event('check-in', `${today}T10:00:00Z`),
        event('no-show', `${today}T11:00:00Z`),
      ]
      expect(computeEngagementPoints(events)).toBe(5) // 10 - 5
    })

    it('aplica teto diário de interações', () => {
      const events = [
        event('interaction', `${today}T10:00:00Z`, 5),
        event('interaction', `${today}T11:00:00Z`, 10),
      ]
      expect(computeEngagementPoints(events)).toBe(10) // apenas 10 pontos do teto
    })

    it('interações de dias diferentes são contadas separadamente', () => {
      const events = [
        event('interaction', `${yesterday}T10:00:00Z`, 10),
        event('interaction', `${today}T10:00:00Z`, 10),
      ]
      expect(computeEngagementPoints(events)).toBe(20) // 10 + 10 (dias diferentes)
    })

    it('não fica negativo com no-shows', () => {
      const events = [event('no-show', `${today}T10:00:00Z`, 10)]
      expect(computeEngagementPoints(events)).toBe(0)
    })

    it('ignora eventos com data inválida', () => {
      const events = [
        { id: 'x1', memberId: 'm1', type: 'check-in' as const, occurredAt: 'não-é-uma-data', quantity: 1 },
        event('check-in', `${today}T10:00:00Z`),
      ]
      expect(computeEngagementPoints(events)).toBe(10)
    })
  })

  describe('getEngagementLevel', () => {
    it('devolve bronze para 0 pontos', () => {
      expect(getEngagementLevel(0).id).toBe('bronze')
    })

    it('devolve prata para 100 pontos', () => {
      expect(getEngagementLevel(100).id).toBe('prata')
    })

    it('devolve ouro para 250 pontos', () => {
      expect(getEngagementLevel(250).id).toBe('ouro')
    })

    it('devolve líder para 1000 pontos', () => {
      expect(getEngagementLevel(1000).id).toBe('lider')
    })

    it('calcula progresso para o próximo nível', () => {
      const level = getEngagementLevel(150) // entre prata (100) e ouro (250)
      expect(level.id).toBe('prata')
      expect(level.nextLevel).toBeTruthy()
      expect(level.nextLevel!.minPoints).toBeGreaterThan(150)
      expect(level.progressToNext).toBe(33) // (150-100)/(250-100) = 33.33%
    })

    it('progresso é 100% no último nível', () => {
      expect(getEngagementLevel(2000).progressToNext).toBe(100)
    })
  })
})
