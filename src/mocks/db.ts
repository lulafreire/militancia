import {
  computeEngagementPoints,
  ENGAGEMENT_LEVELS,
  getEngagementLevel,
  hasDailyInteractionQuota,
} from '@/core/services/engagementCalculator'
import { getCheckInWindow, isCheckInOpen } from '@/core/services/checkInWindow'
import type {
  AdminMetrics,
  AdminSummary,
  AuditEntry,
  ContentReport,
  EngagementEvent,
  Event,
  EventAttendee,
  EventCategory,
  EventRecurrence,
  Member,
  MemberProfile,
  MemberRole,
  NotificationPreferences,
  OnboardingInput,
  PersonalDataExport,
  Post,
  PublicRsvp,
  ReportReason,
  ReportStatus,
  Rsvp,
  Session,
} from '@/core/types/domain'
import { eventsSeed } from '@/mocks/data/events'
import { buildEngagementHistory } from '@/mocks/data/engagement'
import { membersSeed } from '@/mocks/data/members'
import { postsSeed } from '@/mocks/data/posts'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

// Sequência monotônica para garantir ids únicos. `Date.now()` sozinho colide
// quando dois registros são criados no mesmo milissegundo (comum em CI), o que
// faz um `find` por id retornar o registro errado.
let idSequence = 0
function nextId(prefix: string): string {
  idSequence += 1
  return `${prefix}-${Date.now().toString(36)}-${idSequence.toString(36)}`
}

// Estado em memória dos mocks (reiniciado a cada carregamento da página).
const members: Member[] = clone(membersSeed)
const posts: Post[] = clone(postsSeed)
const events: Event[] = clone(eventsSeed)
const publicRsvps: PublicRsvp[] = []
const rsvps: Rsvp[] = []
const noShowKeys = new Set<string>()
const likes = new Set<string>()
const engagementHistory = new Map<string, EngagementEvent[]>()
const reports: ContentReport[] = []
const auditEntries: AuditEntry[] = []
const notificationPreferences = new Map<string, NotificationPreferences>()
const passwordResetTokens = new Map<string, { token: string; expiresAt: string }>()
const loginAttempts = new Map<string, { count: number; firstAt: number }>()

// Versão do termo de consentimento aceito no RSVP público (LGPD).
const PUBLIC_RSVP_CONSENT_VERSION = '2026-11-01'

// Limite de tentativas de login (P1-07): 5 falhas em 15 minutos bloqueiam a conta.
const MAX_LOGIN_ATTEMPTS = 5
const LOGIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000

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
    const { closesAt } = getCheckInWindow(event)
    if (Number.isNaN(closesAt) || closesAt > nowMs) continue

    for (const member of members) {
      const key = `${event.id}:${member.id}`
      const rsvp = rsvps.find((item) => item.eventId === event.id && item.memberId === member.id)
      if (!rsvp || rsvp.status !== 'confirmed' || rsvp.checkedInAt || noShowKeys.has(key)) continue
      noShowKeys.add(key)
      recordEngagement(member.id, 'no-show')
    }
  }
}

function rsvpCountFor(event: Event): number {
  const memberRsvps = rsvps.filter(
    (rsvp) => rsvp.eventId === event.id && rsvp.status === 'confirmed',
  ).length
  const publicCount = publicRsvps.filter((rsvp) => rsvp.eventId === event.id).length
  return event.rsvpCount + memberRsvps + publicCount
}

/** C2.3: membros na fila de espera (FIFO por criação). */
function waitlistCountFor(event: Event): number {
  return rsvps.filter(
    (rsvp) => rsvp.eventId === event.id && rsvp.status === 'waiting',
  ).length
}

function withViewerState(event: Event, memberId: string): Event {
  const rsvp = rsvps.find((item) => item.eventId === event.id && item.memberId === memberId)
  return {
    ...clone(event),
    rsvpCount: rsvpCountFor(event),
    waitlistCount: waitlistCountFor(event),
    hasRsvp: rsvp?.status === 'confirmed',
    hasWaitlist: rsvp?.status === 'waiting',
    checkedIn: Boolean(rsvp?.checkedInAt),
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

function audit(
  actorId: string,
  action: string,
  targetType: string,
  targetId: string,
  details?: string,
): void {
  const actor = members.find((member) => member.id === actorId)
  auditEntries.unshift({
    id: `audit-${Date.now()}-${auditEntries.length}`,
    actorId,
    actorName: actor?.name ?? 'Sistema',
    action,
    targetType,
    targetId,
    createdAt: new Date().toISOString(),
    ...(details ? { details } : {}),
  })
}

function dayKey(iso: string): string {
  return iso.slice(0, 10)
}

function buildDaySeries(
  from: string,
  to: string,
  source: Array<{ date: string }>,
): Array<{ date: string; count: number }> {
  const counts = new Map<string, number>()
  for (const item of source) {
    const key = dayKey(item.date)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  const series: Array<{ date: string; count: number }> = []
  const cursor = new Date(`${dayKey(from)}T00:00:00.000Z`)
  const end = new Date(`${dayKey(to)}T00:00:00.000Z`)
  // Limita a 366 dias para não travar o navegador com séries enormes.
  for (let guard = 0; guard <= 366 && cursor <= end; guard += 1) {
    const key = cursor.toISOString().slice(0, 10)
    series.push({ date: key, count: counts.get(key) ?? 0 })
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return series
}

export interface PostsPageQuery {
  page?: number
  pageSize?: number
  /** Palavra-chave: filtra publicações pelo conteúdo (case-insensitive). */
  q?: string
}

export interface EventsPageQuery {
  page?: number
  pageSize?: number
  q?: string
  city?: string
  period?: 'upcoming' | 'past' | 'all'
  category?: EventCategory
}

export interface CreateEventInput {
  title: string
  description: string
  address: string
  city: string
  state: string
  lat: number
  lng: number
  startsAt: string
  endsAt?: string
  capacity: number
  category: EventCategory
  timezone: string
  imageUrl?: string
  recurrence?: EventRecurrence
}

function normalizePositiveInteger(value: number | undefined, fallback: number, maximum?: number) {
  const normalized = Number.isInteger(value) && (value ?? 0) > 0 ? (value as number) : fallback
  return maximum ? Math.min(normalized, maximum) : normalized
}

export const mockDb = {
  // -------------------------------------------------------------------------
  // Autenticação
  // -------------------------------------------------------------------------
  login(email: string, password?: string): Session {
    const key = email.trim().toLowerCase()
    const attempts = loginAttempts.get(key)
    const now = Date.now()
    if (attempts && now - attempts.firstAt < LOGIN_ATTEMPT_WINDOW_MS && attempts.count >= MAX_LOGIN_ATTEMPTS) {
      throw new Error('Muitas tentativas de acesso. Tente novamente em alguns minutos.')
    }

    const member = members.find(
      (item) => item.email.toLowerCase() === key,
    )
    if (!member && password) {
      // Senha informada para e-mail inexistente: conta a tentativa como falha.
      const next = attempts && now - attempts.firstAt < LOGIN_ATTEMPT_WINDOW_MS
        ? { count: attempts.count + 1, firstAt: attempts.firstAt }
        : { count: 1, firstAt: now }
      loginAttempts.set(key, next)
      throw new Error('Não foi possível entrar. Verifique os dados.')
    }

    const resolved = member ?? resolveMember(email)
    loginAttempts.delete(key)
    return { token: `mock-token-${resolved.id}`, member: clone(resolved) }
  },

  register(input: {
    name: string
    email: string
    password: string
    consent: boolean
  }): Session {
    const email = input.email.trim().toLowerCase()
    if (members.some((member) => member.email.toLowerCase() === email)) {
      throw new Error('Já existe uma conta com este e-mail.')
    }
    if (!input.consent) {
      throw new Error('É necessário aceitar a política de privacidade')
    }
    const member: Member = {
      id: nextId('m'),
      name: input.name.trim(),
      email,
      role: 'militante',
      city: '',
      state: 'SP',
      lat: 0,
      lng: 0,
      mapPrecision: 'district',
      engagementPoints: 0,
      joinedAt: new Date().toISOString(),
      onboardingCompleted: false,
    }
    members.push(member)
    engagementHistory.set(member.id, [])
    return { token: `mock-token-${member.id}`, member: clone(member) }
  },

  requestPasswordReset(email: string): void {
    const member = members.find((item) => item.email.toLowerCase() === email.trim().toLowerCase())
    // Resposta neutra: não revela se o e-mail existe.
    if (!member) return
    const token = `reset-${member.id}-${Date.now()}`
    passwordResetTokens.set(token, {
      token,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    })
  },

  resetPassword(token: string): void {
    const stored = passwordResetTokens.get(token)
    if (!stored || Date.parse(stored.expiresAt) < Date.now()) {
      throw new Error('Token inválido ou expirado.')
    }
    passwordResetTokens.delete(token)
  },

  changePassword(memberId: string, currentPassword: string, nextPassword: string): void {
    const member = members.find((item) => item.id === memberId)
    if (!member) throw new Error('Militante não encontrado')
    if (!currentPassword) throw new Error('Informe a senha atual')
    if (nextPassword.length < 8) throw new Error('A senha precisa de ao menos 8 caracteres')
  },

  getMember(memberId: string): Member | null {
    const member = members.find((item) => item.id === memberId)
    return member ? clone(member) : null
  },

  listMembers(): Member[] {
    return clone(members)
  },

  getMemberProfile(memberId: string): MemberProfile | null {
    const member = members.find((item) => item.id === memberId)
    if (!member) return null
    return {
      id: member.id,
      name: member.name,
      role: member.role,
      city: member.city,
      state: member.state,
      ...(member.avatarUrl ? { avatarUrl: member.avatarUrl } : {}),
      mapPrecision: member.mapPrecision,
      engagementPoints: member.engagementPoints,
      ...(member.bio ? { bio: member.bio } : {}),
      joinedAt: member.joinedAt,
    }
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

  updateAvatar(memberId: string, avatarUrl?: string): Member {
    const member = members.find((item) => item.id === memberId)
    if (!member) throw new Error('Militante não encontrado')
    if (avatarUrl) member.avatarUrl = avatarUrl
    else delete member.avatarUrl
    return clone(member)
  },

  updateMemberRole(actorId: string, memberId: string, role: MemberRole): Member {
    const member = members.find((item) => item.id === memberId)
    if (!member) throw new Error('Militante não encontrado')
    const previousRole = member.role
    member.role = role
    audit(actorId, 'member.role.update', 'member', memberId, `${previousRole} → ${role}`)
    return clone(member)
  },

  deleteAccount(memberId: string): void {
    const index = members.findIndex((item) => item.id === memberId)
    if (index < 0) throw new Error('Militante não encontrado')
    members.splice(index, 1)
    engagementHistory.delete(memberId)
    notificationPreferences.delete(memberId)
    // Soft delete das publicações do usuário (conteúdo moderável permanece no banco).
    for (const post of posts) {
      if (post.authorId === memberId) post.status = 'removed'
    }
  },

  exportPersonalData(memberId: string): PersonalDataExport {
    const member = members.find((item) => item.id === memberId)
    if (!member) throw new Error('Militante não encontrado')
    return {
      generatedAt: new Date().toISOString(),
      member: clone(member),
      posts: clone(posts.filter((post) => post.authorId === memberId)),
      events: clone(events.filter((event) => event.organizerId === memberId)),
      rsvps: clone(rsvps.filter((rsvp) => rsvp.memberId === memberId)),
      engagement: clone(engagementHistory.get(memberId) ?? []),
    }
  },

  getNotificationPreferences(memberId: string): NotificationPreferences {
    const stored = notificationPreferences.get(memberId)
    if (stored) return clone(stored)
    return { pushEnabled: false, updatedAt: new Date().toISOString() }
  },

  setNotificationPreferences(memberId: string, pushEnabled: boolean): NotificationPreferences {
    const preferences: NotificationPreferences = {
      pushEnabled,
      updatedAt: new Date().toISOString(),
    }
    notificationPreferences.set(memberId, preferences)
    return clone(preferences)
  },

  // -------------------------------------------------------------------------
  // Feed
  // -------------------------------------------------------------------------
  listPosts(viewerId: string): Post[] {
    return clone(posts)
      .filter((post) => post.status === 'published')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((post) => withViewerLikes(post, viewerId))
  },

  listPostsPage(
    viewerId: string,
    query: PostsPageQuery = {},
  ): { items: Post[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } } {
    const page = normalizePositiveInteger(query.page, 1)
    const pageSize = normalizePositiveInteger(query.pageSize, 10, 50)
    const termo = (query.q ?? '').trim().toLocaleLowerCase('pt-BR')
    const todas = mockDb.listPosts(viewerId)
    const all =
      termo === ''
        ? todas
        : todas.filter((publicacao) => publicacao.content.toLocaleLowerCase('pt-BR').includes(termo))
    const start = (page - 1) * pageSize
    return {
      items: all.slice(start, start + pageSize),
      pagination: {
        page,
        pageSize,
        total: all.length,
        totalPages: Math.max(1, Math.ceil(all.length / pageSize)),
      },
    }
  },

  createPost(authorId: string, input: { content: string; imageUrls?: string[] }): Post {
    const post: Post = {
      id: nextId('post'),
      authorId,
      content: input.content.trim(),
      ...(input.imageUrls?.length ? { imageUrls: input.imageUrls.slice(0, 4) } : {}),
      likes: 0,
      likedByMe: false,
      comments: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      status: 'published',
      reportsCount: 0,
    }
    posts.unshift(post)
    recordEngagement(authorId, 'post')
    return clone(post)
  },

  updatePost(
    postId: string,
    authorId: string,
    input: { content: string; imageUrls?: string[] },
  ): Post {
    const post = posts.find((item) => item.id === postId)
    if (!post) throw new Error('Publicação não encontrada')
    if (post.authorId !== authorId) throw new Error('Você só pode editar suas próprias publicações')
    const timestamp = new Date().toISOString()
    post.content = input.content.trim()
    if (input.imageUrls) post.imageUrls = input.imageUrls.slice(0, 4)
    post.updatedAt = timestamp
    post.editedAt = timestamp
    return withViewerLikes(post, authorId)
  },

  deletePost(postId: string, authorId: string): void {
    const index = posts.findIndex((item) => item.id === postId)
    if (index < 0) throw new Error('Publicação não encontrada')
    const post = posts[index]
    if (post.authorId !== authorId) throw new Error('Você só pode excluir suas próprias publicações')
    post.status = 'removed'
    post.updatedAt = new Date().toISOString()

    // E5 — estorna a pontuação da publicação excluída.
    const autor = members.find((item) => item.id === authorId)
    if (autor) {
      autor.engagementPoints = Math.max(0, autor.engagementPoints - 3)
    }
  },

  moderatePost(postId: string, actorId: string, action: 'remove' | 'restore'): Post {
    const post = posts.find((item) => item.id === postId)
    if (!post) throw new Error('Publicação não encontrada')
    post.status = action === 'remove' ? 'removed' : 'published'
    post.updatedAt = new Date().toISOString()
    audit(actorId, `post.${action}`, 'post', postId)
    return clone(post)
  },

  reportContent(input: {
    targetType: 'post' | 'comment'
    targetId: string
    reporterId: string
    reason: ReportReason
    details?: string
  }): ContentReport {
    const report: ContentReport = {
      id: `report-${Date.now()}-${reports.length}`,
      targetType: input.targetType,
      targetId: input.targetId,
      reporterId: input.reporterId,
      reason: input.reason,
      ...(input.details ? { details: input.details } : {}),
      status: 'open',
      createdAt: new Date().toISOString(),
    }
    reports.unshift(report)
    if (input.targetType === 'post') {
      const post = posts.find((item) => item.id === input.targetId)
      if (post) post.reportsCount += 1
    }
    return clone(report)
  },

  listReports(): ContentReport[] {
    return clone(reports)
  },

  resolveReport(reportId: string, actorId: string, status: ReportStatus): ContentReport {
    const report = reports.find((item) => item.id === reportId)
    if (!report) throw new Error('Denúncia não encontrada')
    report.status = status
    report.resolvedAt = new Date().toISOString()
    report.resolvedBy = actorId
    audit(actorId, `report.${status}`, 'report', reportId)
    return clone(report)
  },

  toggleLike(postId: string, memberId: string): Post {
    const post = posts.find((item) => item.id === postId)
    if (!post) throw new Error('Publicação não encontrada')
    const key = `${postId}:${memberId}`
    post.updatedAt = new Date().toISOString()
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
      id: nextId('comment'),
      authorId,
      content: content.trim(),
      createdAt: new Date().toISOString(),
    })
    post.updatedAt = new Date().toISOString()
    recordInteraction(authorId)
    return withViewerLikes(post, authorId)
  },

  // -------------------------------------------------------------------------
  // Eventos
  // -------------------------------------------------------------------------
  listEvents(memberId: string): Event[] {
    applyNoShowsForEndedEvents(new Date())
    return clone(events)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((event) => withViewerState(event, memberId))
  },

  listEventsPage(
    memberId: string,
    query: EventsPageQuery = {},
  ): { items: Event[]; pagination: { page: number; pageSize: number; total: number; totalPages: number } } {
    const page = normalizePositiveInteger(query.page, 1)
    const pageSize = normalizePositiveInteger(query.pageSize, 12, 100)
    const normalizedQuery = query.q?.trim().toLocaleLowerCase('pt-BR') ?? ''
    const now = Date.now()

    const filtered = mockDb.listEvents(memberId).filter((event) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        event.title.toLocaleLowerCase('pt-BR').includes(normalizedQuery) ||
        event.description.toLocaleLowerCase('pt-BR').includes(normalizedQuery) ||
        event.city.toLocaleLowerCase('pt-BR').includes(normalizedQuery) ||
        event.address.toLocaleLowerCase('pt-BR').includes(normalizedQuery)
      const matchesCity = !query.city || event.city === query.city
      const matchesCategory = !query.category || event.category === query.category
      const startsAt = Date.parse(event.startsAt)
      const matchesPeriod =
        !query.period ||
        query.period === 'all' ||
        (query.period === 'upcoming' ? startsAt >= now : startsAt < now)
      return matchesQuery && matchesCity && matchesCategory && matchesPeriod
    })

    const start = (page - 1) * pageSize
    return {
      items: filtered.slice(start, start + pageSize),
      pagination: {
        page,
        pageSize,
        total: filtered.length,
        totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
      },
    }
  },

  getEvent(eventId: string, memberId: string): Event | null {
    applyNoShowsForEndedEvents(new Date())
    const event = events.find((item) => item.id === eventId)
    return event ? withViewerState(event, memberId) : null
  },

  getEventByPublicToken(token: string): Event | null {
    applyNoShowsForEndedEvents(new Date())
    const event = events.find((item) => item.publicToken === token)
    // Página pública: sem observador — `hasWaitlist` é false e a fila é só contagem.
    return event
      ? clone({ ...event, rsvpCount: rsvpCountFor(event), waitlistCount: waitlistCountFor(event), hasWaitlist: false })
      : null
  },

  createEvent(organizerId: string, input: CreateEventInput): Event {
    const timestamp = new Date().toISOString()
    const event: Event = {
      id: nextId('e'),
      title: input.title.trim(),
      description: input.description.trim(),
      address: input.address.trim(),
      city: input.city.trim(),
      state: input.state.toUpperCase(),
      lat: input.lat,
      lng: input.lng,
      startsAt: input.startsAt,
      ...(input.endsAt ? { endsAt: input.endsAt } : {}),
      createdAt: timestamp,
      updatedAt: timestamp,
      capacity: input.capacity,
      rsvpCount: 0,
      waitlistCount: 0,
      publicToken: nextId('pub'),
      checkedIn: false,
      hasRsvp: false,
      hasWaitlist: false,
      organizerId,
      category: input.category,
      ...(input.imageUrl ? { imageUrl: input.imageUrl } : {}),
      timezone: input.timezone,
      ...(input.recurrence ? { recurrence: input.recurrence } : {}),
      status: 'scheduled',
      checkInCode: `CHK${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    }
    events.push(event)
    audit(organizerId, 'event.create', 'event', event.id, event.title)
    return clone(event)
  },

  updateEvent(eventId: string, actorId: string, input: CreateEventInput): Event {
    const event = events.find((item) => item.id === eventId)
    if (!event) throw new Error('Evento não encontrado')
    Object.assign(event, {
      title: input.title.trim(),
      description: input.description.trim(),
      address: input.address.trim(),
      city: input.city.trim(),
      state: input.state.toUpperCase(),
      lat: input.lat,
      lng: input.lng,
      startsAt: input.startsAt,
      capacity: input.capacity,
      category: input.category,
      timezone: input.timezone,
      updatedAt: new Date().toISOString(),
    })
    if (input.endsAt) event.endsAt = input.endsAt
    else delete event.endsAt
    if (input.imageUrl) event.imageUrl = input.imageUrl
    if (input.recurrence) event.recurrence = input.recurrence
    audit(actorId, 'event.update', 'event', event.id, event.title)
    return clone(event)
  },

  cancelEvent(eventId: string, actorId: string): Event {
    const event = events.find((item) => item.id === eventId)
    if (!event) throw new Error('Evento não encontrado')
    event.status = 'cancelled'
    event.updatedAt = new Date().toISOString()
    audit(actorId, 'event.cancel', 'event', event.id, event.title)
    return clone(event)
  },

  listAttendees(eventId: string): EventAttendee[] {
    // C2.3: quem está na fila de espera ainda não é inscrito — fora da lista.
    const memberAttendees: EventAttendee[] = rsvps
      .filter((rsvp) => rsvp.eventId === eventId && rsvp.status !== 'waiting')
      .map((rsvp) => {
        const member = members.find((item) => item.id === rsvp.memberId)
        return {
          id: rsvp.id,
          name: member?.name ?? 'Militante',
          ...(member?.email ? { email: member.email } : {}),
          source: 'member' as const,
          status: rsvp.status === 'cancelled' ? ('cancelled' as const) : ('confirmed' as const),
          registeredAt: rsvp.createdAt,
          ...(rsvp.checkedInAt ? { checkedInAt: rsvp.checkedInAt } : {}),
        }
      })

    const publicAttendees: EventAttendee[] = publicRsvps
      .filter((rsvp) => rsvp.eventId === eventId)
      .map((rsvp) => ({
        id: rsvp.id,
        name: rsvp.name,
        email: rsvp.email,
        ...(rsvp.phone ? { phone: rsvp.phone } : {}),
        source: 'public' as const,
        status: 'confirmed' as const,
        registeredAt: rsvp.createdAt,
      }))

    return [...memberAttendees, ...publicAttendees].sort((left, right) =>
      right.registeredAt.localeCompare(left.registeredAt),
    )
  },

  // Exposto para testes/rotinas: processa no-shows de eventos já encerrados.
  processEndedEvents(now: Date = new Date()): void {
    applyNoShowsForEndedEvents(now)
  },

  confirmRsvp(eventId: string, memberId: string): Event {
    const event = events.find((item) => item.id === eventId)
    if (!event) throw new Error('Evento não encontrado')
    if (event.status === 'cancelled') throw new Error('Este evento foi cancelado')

    const existing = rsvps.find((item) => item.eventId === eventId && item.memberId === memberId)
    if (existing?.status === 'confirmed') return withViewerState(event, memberId)

    const timestamp = new Date().toISOString()
    event.updatedAt = timestamp

    // C2.3: lotado → fila de espera (sem pontos); a promoção é que confirma.
    if (rsvpCountFor(event) >= event.capacity) {
      if (existing) {
        existing.status = 'waiting'
        existing.updatedAt = timestamp
        delete existing.cancelledAt
      } else {
        rsvps.push({
          id: `rsvp-${eventId}-${memberId}`,
          eventId,
          memberId,
          status: 'waiting',
          createdAt: timestamp,
          updatedAt: timestamp,
        })
      }
      return withViewerState(event, memberId)
    }

    if (existing) {
      existing.status = 'confirmed'
      existing.updatedAt = timestamp
      delete existing.cancelledAt
    } else {
      rsvps.push({
        id: `rsvp-${eventId}-${memberId}`,
        eventId,
        memberId,
        status: 'confirmed',
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      recordEngagement(memberId, 'rsvp')
    }
    return withViewerState(event, memberId)
  },

  cancelRsvp(eventId: string, memberId: string): Event {
    const event = events.find((item) => item.id === eventId)
    if (!event) throw new Error('Evento não encontrado')

    const existing = rsvps.find((item) => item.eventId === eventId && item.memberId === memberId)
    if (existing && existing.status !== 'cancelled') {
      const timestamp = new Date().toISOString()
      event.updatedAt = timestamp
      const tinhaVagaConfirmada = existing.status === 'confirmed'
      existing.status = 'cancelled'
      existing.updatedAt = timestamp
      existing.cancelledAt = timestamp

      // C2.3: quem cancelou tinha vaga confirmada → promove o primeiro da fila
      // (FIFO), que recebe os +5 de engajamento na confirmação.
      if (tinhaVagaConfirmada) {
        const primeiroDaFila = rsvps
          .filter((rsvp) => rsvp.eventId === eventId && rsvp.status === 'waiting')
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))[0]
        if (primeiroDaFila) {
          primeiroDaFila.status = 'confirmed'
          primeiroDaFila.updatedAt = timestamp
          recordEngagement(primeiroDaFila.memberId, 'rsvp')
        }
      }
    }
    return withViewerState(event, memberId)
  },

  checkIn(eventId: string, memberId: string, now: Date = new Date()): Event {
    const event = events.find((item) => item.id === eventId)
    if (!event) throw new Error('Evento não encontrado')
    const rsvp = rsvps.find((item) => item.eventId === eventId && item.memberId === memberId)
    if (!rsvp || rsvp.status !== 'confirmed') {
      throw new Error('Confirme sua presença antes do check-in')
    }
    if (rsvp.checkedInAt) return withViewerState(event, memberId)
    if (!isCheckInOpen(event, now)) {
      const { opensAt } = getCheckInWindow(event)
      throw new Error(
        now.getTime() < opensAt
          ? 'O check-in ainda não está disponível'
          : 'O prazo de check-in terminou',
      )
    }
    rsvp.checkedInAt = now.toISOString()
    rsvp.updatedAt = now.toISOString()
    event.updatedAt = now.toISOString()
    recordEngagement(memberId, 'check-in')
    return withViewerState(event, memberId)
  },

  /** Check-in feito pelo organizador lendo o QR code do evento. */
  checkInByCode(code: string, memberId: string, now: Date = new Date()): Event {
    const normalized = code.trim().toUpperCase()
    const event = events.find((item) => item.checkInCode.toUpperCase() === normalized)
    if (!event) throw new Error('Código de check-in inválido')
    return mockDb.checkIn(event.id, memberId, now)
  },

  addPublicRsvp(
    eventId: string,
    input: { name: string; email: string; phone?: string; consent?: boolean },
  ): PublicRsvp {
    const event = events.find((item) => item.id === eventId)
    if (!event) throw new Error('Evento não encontrado')
    if (event.status === 'cancelled') throw new Error('Este evento foi cancelado')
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

  // -------------------------------------------------------------------------
  // Painel administrativo
  // -------------------------------------------------------------------------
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
        posts: posts.filter(
          (post) => post.authorId === member.id && post.status === 'published',
        ).length,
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
      totalPosts: posts.filter((post) => post.status === 'published').length,
      totalEvents: events.length,
      totalRsvps,
      topMilitants,
      postsByAuthor,
      membersByLevel,
    }
  },

  getAdminMetrics(from: string, to: string): AdminMetrics {
    const fromMs = Date.parse(from)
    const toMs = Date.parse(to)
    const inRange = (iso: string) => {
      const value = Date.parse(iso)
      return value >= fromMs && value <= toMs
    }

    const rsvpDates = rsvps
      .filter((rsvp) => rsvp.status === 'confirmed' && inRange(rsvp.createdAt))
      .map((rsvp) => ({ date: rsvp.createdAt }))
    const memberDates = members
      .filter((member) => inRange(member.joinedAt))
      .map((member) => ({ date: member.joinedAt }))
    const postDates = posts
      .filter((post) => inRange(post.createdAt))
      .map((post) => ({ date: post.createdAt }))

    return {
      from,
      to,
      rsvpByDay: buildDaySeries(from, to, rsvpDates),
      memberGrowth: buildDaySeries(from, to, memberDates),
      postsByDay: buildDaySeries(from, to, postDates),
    }
  },

  listAuditEntries(): AuditEntry[] {
    return clone(auditEntries)
  },
}
