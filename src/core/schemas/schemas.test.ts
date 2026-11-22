import { describe, expect, it } from 'vitest'
import { computeEngagementPoints } from '@/core/services/engagementCalculator'
import {
  eventSchema,
  loginSchema,
  memberSchema,
  onboardingSchema,
  postSchema,
} from '@/core/schemas'
import { buildEngagementHistory } from '@/mocks/data/engagement'
import { eventsSeed } from '@/mocks/data/events'
import { membersSeed } from '@/mocks/data/members'
import { postsSeed } from '@/mocks/data/posts'

describe('schemas x dados mockados', () => {
  it('valida os 20 militantes', () => {
    expect(membersSeed).toHaveLength(20)
    for (const member of membersSeed) {
      expect(memberSchema.safeParse(member).success, member.id).toBe(true)
    }
  })

  it('valida os eventos', () => {
    for (const event of eventsSeed) {
      expect(eventSchema.safeParse(event).success, event.id).toBe(true)
    }
  })

  it('valida as publicações', () => {
    for (const post of postsSeed) {
      expect(postSchema.safeParse(post).success, post.id).toBe(true)
    }
  })

  it('o histórico de engajamento soma exatamente os pontos iniciais', () => {
    for (const member of membersSeed) {
      const history = buildEngagementHistory(member)
      expect(computeEngagementPoints(history), member.id).toBe(member.engagementPoints)
    }
  })

  it('rejeita e-mail inválido no login', () => {
    expect(loginSchema.safeParse({ email: 'invalido', password: '123456' }).success).toBe(false)
  })

  it('exige senha com ao menos 6 caracteres', () => {
    expect(loginSchema.safeParse({ email: 'ana@militancia.org', password: '123' }).success).toBe(
      false,
    )
  })

  it('valida dados de onboarding', () => {
    const result = onboardingSchema.safeParse({
      name: 'Ana Souza',
      city: 'São Paulo',
      state: 'SP',
      lat: -23.55,
      lng: -46.63,
      mapPrecision: 'district',
    })
    expect(result.success).toBe(true)
  })

  it('rejeita UF inválida no onboarding', () => {
    const result = onboardingSchema.safeParse({
      name: 'Ana Souza',
      city: 'São Paulo',
      state: 'SPX',
      lat: -23.55,
      lng: -46.63,
      mapPrecision: 'district',
    })
    expect(result.success).toBe(false)
  })
})
