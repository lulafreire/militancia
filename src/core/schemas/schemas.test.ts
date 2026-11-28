import { describe, expect, it } from 'vitest'
import { computeEngagementPoints } from '@/core/services/engagementCalculator'
import {
  eventSchema,
  loginSchema,
  memberSchema,
  memberSummarySchema,
  onboardingSchema,
  postSchema,
  publicRsvpFormSchema,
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

  it('valida a projeção pública dos militantes', () => {
    const summary = memberSummarySchema.parse(membersSeed[0])

    expect(summary.id).toBe('m1')
    expect(summary).not.toHaveProperty('email')
    expect(summary).not.toHaveProperty('lat')
    expect(summary).not.toHaveProperty('lng')
    expect(summary).not.toHaveProperty('joinedAt')
    expect(summary).not.toHaveProperty('onboardingCompleted')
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

  it('aceita publicação somente com foto', () => {
    const result = postSchema.safeParse({
      id: 'post-foto',
      authorId: 'm1',
      content: '',
      imageUrls: ['data:image/png;base64,iVBORw0KGgo='],
      likes: 0,
      likedByMe: false,
      comments: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'published',
      reportsCount: 0,
    })
    expect(result.success).toBe(true)
  })

  it('rejeita publicação sem texto e sem foto', () => {
    const result = postSchema.safeParse({
      id: 'post-vazio',
      authorId: 'm1',
      content: '   ',
      likes: 0,
      likedByMe: false,
      comments: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'published',
      reportsCount: 0,
    })
    expect(result.success).toBe(false)
  })

  it('rejeita mais de quatro fotos na publicação', () => {
    const result = postSchema.safeParse({
      id: 'post-fotos',
      authorId: 'm1',
      content: 'Fotos do ato',
      imageUrls: Array.from({ length: 5 }, (_, index) => `https://example.org/foto-${index}.jpg`),
      likes: 0,
      likedByMe: false,
      comments: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'published',
      reportsCount: 0,
    })
    expect(result.success).toBe(false)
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

  it('exige consentimento LGPD no RSVP público', () => {
    const base = { name: 'Visitante Teste', email: 'visitante@example.org' }
    expect(publicRsvpFormSchema.safeParse(base).success).toBe(false)
    expect(publicRsvpFormSchema.safeParse({ ...base, consent: false }).success).toBe(false)
    expect(publicRsvpFormSchema.safeParse({ ...base, consent: true }).success).toBe(true)
  })
})
