import {
  computeEngagementPoints,
  ENGAGEMENT_LEVELS,
  getEngagementLevel,
  hasDailyInteractionQuota,
} from '@/core/services/engagementCalculator'
import { getCheckInWindow, isCheckInOpen } from '@/core/services/checkInWindow'
import type {
  AdminSummary,
  EngagementEvent,
  Event,
  Member,
  OnboardingInput,
  Post,
  PublicRsvp,
  Session,
} from '@/core/types/domain'
import { eventsSeed } from '@/mocks/data/events'
import { buildEngagementHistory } from '@/mocks/data/engagement'
import { membersSeed } from '@/mocks/data/members'
import { postsSeed } from '@/mocks/data/posts'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

// Estado em memória dos mocks (reiniciado a cada carregamento da página).
const members: Member[] = clone(membersSeed)
const posts: Post[] = clone(postsSeed)
const events: Event[] = clone(eventsSeed)
const publicRsvps: PublicRsvp[] = []
const rsvpKeys = new Set<string>()
const checkInKeys = new Set<string>()
const noShowKeys = new Set<string>()
const likes = new Set<string>()
const engagementHistory = new Map<string, EngagementEvent[]>()

// Versão do termo de consentimento aceito no RSVP público (LGPD).
const PUBLIC_RSVP_CONSENT_VERSION = '2026-11-01'

for (const member of members) {
  engagementHistory.set(member.id, buildEngagementHistory(member))
}

function recordEngagement(memberId: string, type: EngagementEvent['type']): void {
  const member = members.find((item) => item.id === memberId)
  if (!member) return
  const history = engagementHistory.get(memberId) ?? []
  history.unshift({
    id: `eng-runtime-${memberId}-${history.length}`,
    memberId,
    type,
    occurredAt: new Date().toISOString(),
    quantity: 1,
  })
  engagementHistory.set(memberId, history)
  member.engagementPoints = computeEngagementPoints(history)
}

// Registra uma interação (curtir/comentar) só enquanto houver cota diária.
function recordInteraction(memberId: string): void {
  const history = engagementHistory.get(memberId) ?? []
  const now = new Date().toISOString()
  if (!hasDailyInteractionQuota(history, now)) return
  recordEngagement(memberId, 'interaction')
}

// No-show: quem confirmou presença e não fez check-in após o fim do evento perde -5.
function applyNoShowsForEndedEvents(now: Date): void {
  const nowMs = now.getTime()

  for (const event of events) {
    const endsAt = new Date(event.endsAt ?? event.startsAt).getTime()
    if (Number.isNaN(endsAt) || endsAt > nowMs) continue

    for (const member of members) {
      const key = `${event.id}:${member.id}`
      if (!rsvpKeys.has(key) || checkInKeys.has(key) || noShowKeys.has(key)) continue
      noShowKeys.add(key)
      recordEngagement(member.id, 'no-show')
    }
  }
}

function rsvpCountFor(event: Event): number {
  let extra = 0
  for (const key of rsvpKeys) {
    if (key.startsWith(`${event.id}:`)) extra += 1
  }
  extra += publicRsvps.filter((rsvp) => rsvp.eventId === event.id).length
  return event.rsvpCount + extra
}

function withViewerState(event: Event, memberId: string): Event {
  return {
    ...clone(event),
    rsvpCount: rsvpCountFor(event),
    hasRsvp: rsvpKeys.has(`${event.id}:${memberId}`),
    checkedIn: checkInKeys.has(`${event.id}:${memberId}`),
  }
}

function withViewerLikes(post: Post, memberId: string): Post {
  return { ...clone(post), likedByMe: likes.has(`${post.id}:${memberId}`) }
}

function resolveMember(email?: string): Member {
  if (email) {
    const found = members.find(
      (member) => member.email.toLowerCase() === email.trim().toLowerCase(),
    )
    if (found) return found
  }
  return members[0]
}

export const mockDb = {
  login(email: string): Session {
    const member = resolveMember(email)
    return { token: `mock-token-${member.id}`, member: clone(member) }
  },

  getMember(memberId: string): Member | null {
    const member = members.find((item) => item.id === memberId)
    return member ? clone(member) : null
  },

  listMembers(): Member[] {
    return clone(members)
  },

  updateProfile(memberId: string, input: OnboardingInput): Member {
    const member = members.find((item) => item.id === memberId)
    if (!member) throw new Error('Militante não encontrado')
    Object.assign(member, {
      name: input.name,
      bio: input.bio,
      avatarUrl: input.avatarUrl ?? member.avatarUrl,
      city: input.city,
      state: input.state.toUpperCase(),
      lat: input.lat,
      lng: input.lng,
      mapPrecision: input.mapPrecision,
      onboardingCompleted: true,
    })
    return clone(member)
  },

  listPosts(viewerId: string): Post[] {
    return clone(posts)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((post) => withViewerLikes(post, viewerId))
  },

  createPost(authorId: string, input: { content: string; imageUrls?: string[] }): Post {
    const post: Post = {
      id: `post-${Date.now()}`,
      authorId,
      content: input.content.trim(),
      ...(input.imageUrls?.length ? { imageUrls: input.imageUrls.slice(0, 4) } : {}),
      likes: 0,
      likedByMe: false,
      comments: [],
      createdAt: new Date().toISOString(),
    }
    posts.unshift(post)
    recordEngagement(authorId, 'post')
    return clone(post)
  },

  toggleLike(postId: string, memberId: string): Post {
    const post = posts.find((item) => item.id === postId)
    if (!post) throw new Error('Publicação não encontrada')
    const key = `${postId}:${memberId}`
    if (likes.has(key)) {
      likes.delete(key)
      post.likes = Math.max(0, post.likes - 1)
    } else {
      likes.add(key)
      post.likes += 1
      recordInteraction(memberId)
    }
    return withViewerLikes(post, memberId)
  },

  addComment(postId: string, authorId: string, content: string): Post {
    const post = posts.find((item) => item.id === postId)
    if (!post) throw new Error('Publicação não encontrada')
    post.comments.push({
      id: `comment-${Date.now()}`,
      authorId,
      content: content.trim(),
      createdAt: new Date().toISOString(),
    })
    recordInteraction(authorId)
    return withViewerLikes(post, authorId)
  },

  listEvents(memberId: string): Event[] {
    applyNoShowsForEndedEvents(new Date())
    return clone(events)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((event) => withViewerState(event, memberId))
  },

  getEvent(eventId: string, memberId: string): Event | null {
    applyNoShowsForEndedEvents(new Date())
    const event = events.find((item) => item.id === eventId)
    return event ? withViewerState(event, memberId) : null
  },

  getEventByPublicToken(token: string): Event | null {
    applyNoShowsForEndedEvents(new Date())
    const event = events.find((item) => item.publicToken === token)
    return event ? clone({ ...event, rsvpCount: rsvpCountFor(event) }) : null
  },

  // Exposto para testes/rotinas: processa no-shows de eventos já encerrados.
  processEndedEvents(now: Date = new Date()): void {
    applyNoShowsForEndedEvents(now)
  },

  toggleRsvp(eventId: string, memberId: string): Event {
    const event = events.find((item) => item.id === eventId)
    if (!event) throw new Error('Evento não encontrado')
    const key = `${eventId}:${memberId}`
    if (rsvpKeys.has(key)) {
      rsvpKeys.delete(key)
    } else {
      if (rsvpCountFor(event) >= event.capacity) {
        throw new Error('Vagas esgotadas')
      }
      rsvpKeys.add(key)
      recordEngagement(memberId, 'rsvp')
    }
    return withViewerState(event, memberId)
  },

  checkIn(eventId: string, memberId: string, now: Date = new Date()): Event {
    const event = events.find((item) => item.id === eventId)
    if (!event) throw new Error('Evento não encontrado')
    const key = `${eventId}:${memberId}`
    if (!rsvpKeys.has(key)) throw new Error('Confirme sua presença antes do check-in')
    if (checkInKeys.has(key)) return withViewerState(event, memberId)
    if (!isCheckInOpen(event, now)) {
      const { opensAt } = getCheckInWindow(event)
      throw new Error(
        now.getTime() < opensAt
          ? 'O check-in ainda não está disponível'
          : 'O prazo de check-in terminou',
      )
    }
    checkInKeys.add(key)
    recordEngagement(memberId, 'check-in')
    return withViewerState(event, memberId)
  },

  addPublicRsvp(
    eventId: string,
    input: { name: string; email: string; phone?: string; consent?: boolean },
  ): PublicRsvp {
    const event = events.find((item) => item.id === eventId)
    if (!event) throw new Error('Evento não encontrado')
    if (rsvpCountFor(event) >= event.capacity) {
      throw new Error('Vagas esgotadas')
    }
    if (!input.consent) {
      throw new Error('É necessário aceitar a política de privacidade')
    }
    const email = input.email.trim().toLowerCase()
    if (publicRsvps.some((rsvp) => rsvp.eventId === eventId && rsvp.email === email)) {
      throw new Error('Este e-mail já está confirmado para este evento')
    }
    const timestamp = new Date().toISOString()
    const rsvp: PublicRsvp = {
      id: `pub-rsvp-${Date.now()}-${publicRsvps.length}`,
      eventId,
      name: input.name.trim(),
      email,
      phone: input.phone,
      createdAt: timestamp,
      consentGivenAt: timestamp,
      consentVersion: PUBLIC_RSVP_CONSENT_VERSION,
    }
    publicRsvps.push(rsvp)
    return clone(rsvp)
  },

  getEngagementHistory(memberId: string): EngagementEvent[] {
    return clone(engagementHistory.get(memberId) ?? []).sort((a, b) =>
      b.occurredAt.localeCompare(a.occurredAt),
    )
  },

  getAdminSummary(): AdminSummary {
    const totalRsvps = events.reduce((total, event) => total + rsvpCountFor(event), 0)
    const topMilitants = [...members]
      .sort((a, b) => b.engagementPoints - a.engagementPoints)
      .slice(0, 5)
      .map((member) => ({
        member: clone(member),
        points: member.engagementPoints,
        level: getEngagementLevel(member.engagementPoints).id,
      }))

    const postsByAuthor = members
      .map((member) => ({
        name: member.name,
        posts: posts.filter((post) => post.authorId === member.id).length,
      }))
      .filter((entry) => entry.posts > 0)
      .sort((a, b) => b.posts - a.posts)
      .slice(0, 5)

    const membersByLevel = ENGAGEMENT_LEVELS.map((level) => ({
      level: level.label,
      count: members.filter((member) => getEngagementLevel(member.engagementPoints).id === level.id)
        .length,
      color: level.color,
    }))

    return {
      totalMembers: members.length,
      totalPosts: posts.length,
      totalEvents: events.length,
      totalRsvps,
      topMilitants,
      postsByAuthor,
      membersByLevel,
    }
  },
}
