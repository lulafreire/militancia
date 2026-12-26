// Tipos de domínio do app (validados pelos schemas zod em core/schemas).

export type MemberRole = 'militante' | 'dirigente' | 'admin'

// Precisão de exibição da localização no mapa (privacidade / LGPD).
export type MapPrecision = 'exact' | 'approx' | 'district'

export interface Member {
  id: string
  name: string
  email: string
  role: MemberRole
  city: string
  state: string
  avatarUrl?: string
  lat: number
  lng: number
  mapPrecision: MapPrecision
  engagementPoints: number
  bio?: string
  joinedAt: string
  onboardingCompleted: boolean
  /** F1 — perfis sociais públicos (URLs https validadas pela API). */
  socialLinks?: SocialLinks
  /** F2 — áreas de interesse do militante (slugs do catálogo). */
  interests?: InterestArea[]
}

/** F1 — perfis sociais do militante (URLs completas ou null quando não informadas). */
export interface SocialLinks {
  instagram?: string | null
  facebook?: string | null
  x?: string | null
  linkedin?: string | null
}

/**
 * Projeção pública de um militante. Omite dados de contato, onboarding e
 * coordenadas para que listagens e o feed não recebam campos desnecessários.
 */
export interface MemberSummary {
  id: string
  name: string
  role: MemberRole
  city: string
  state: string
  avatarUrl?: string
  mapPrecision: MapPrecision
  engagementPoints: number
  bio?: string
}

export interface PaginationMeta {
  page: number
  pageSize: number
  total: number
  totalPages: number
}

export interface PaginatedResponse<T> {
  items: T[]
  pagination: PaginationMeta
}

export interface MemberCityFacet {
  city: string
  state: string
  count: number
}

export interface DirectoryMembersResponse extends PaginatedResponse<MemberSummary> {
  facets: {
    cities: MemberCityFacet[]
  }
}

// Militante já com a localização tratada para exibição pública no mapa.
export interface MapMember extends Member {
  coordinatesObfuscated: boolean
}

export interface PostComment {
  id: string
  authorId: string
  content: string
  createdAt: string
}

// Moderação: conteúdo removido pelo admin continua no banco, mas some do feed.
export type ContentStatus = 'published' | 'removed'

export interface Post {
  id: string
  authorId: string
  content: string
  imageUrls?: string[]
  likes: number
  likedByMe: boolean
  comments: PostComment[]
  createdAt: string
  updatedAt: string
  // Metadados de edição e moderação (P1-01/P2-05).
  editedAt?: string
  status: ContentStatus
  reportsCount: number
}

export type EventCategory = 'assembleia' | 'panfletagem' | 'formacao' | 'ato' | 'outro'

/** F2 — áreas temáticas de interesse (catálogo da migration 007). */
export type InterestArea =
  | 'cultura'
  | 'esportes'
  | 'formacao'
  | 'mulheres'
  | 'negro'
  | 'sindical'
  | 'juventude'
  | 'lgbtqia'

/** F3 — tipos de interação da organização com o militante. */
export type InteractionType = 'ligacao' | 'encontro' | 'reuniao'

/** F3 — interação registrada (mobilização individualizada). */
export interface MemberInteraction {
  id: string
  /** Omitido quando o admin que registrou foi removido da plataforma. */
  adminId?: string
  /** Snapshot do nome de quem registrou (sobrevive à remoção do admin). */
  adminName: string
  memberId: string
  type: InteractionType
  notes?: string
  occurredAt: string
}

/** F3 — corpo de registro de interação; `occurredAt` omitido = agora. */
export interface InteractionInput {
  type: InteractionType
  notes?: string
  occurredAt?: string
}

/** F4 — canal contínuo do militante com a secretaria. */
export interface ChatThread {
  id: string
  memberId: string
  /** Preenchido na listagem da organização (caixa de entrada). */
  memberName?: string
  status: 'open' | 'closed'
  /** Prévia da última mensagem (listagem). */
  lastMessage?: string
  createdAt: string
  updatedAt: string
}

/** F4 — mensagem do chat; remetente preservado como snapshot. */
export interface ChatMessage {
  id: string
  threadId: string
  /** Omitido quando o remetente foi removido da plataforma. */
  senderId?: string
  senderName: string
  senderRole: MemberRole
  content: string
  createdAt: string
}

export type EventStatus = 'scheduled' | 'cancelled'

export interface EventRecurrence {
  frequency: 'weekly' | 'biweekly' | 'monthly'
  until?: string
}

export interface Event {
  id: string
  title: string
  description: string
  address: string
  city: string
  state: string
  lat: number
  lng: number
  startsAt: string
  endsAt?: string
  createdAt: string
  updatedAt: string
  capacity: number
  rsvpCount: number
  /** Membros na fila de espera (C2.3) — o `Event` do contrato exige. */
  waitlistCount: number
  publicToken: string
  checkedIn: boolean
  hasRsvp: boolean
  /** O observador está na fila de espera deste evento (C2.3). */
  hasWaitlist: boolean
  // Campos operacionais do evento (P2-05).
  organizerId?: string
  category: EventCategory
  /** F2 — área temática do evento; ausente quando o evento não tem área. */
  area?: InterestArea
  imageUrl?: string
  timezone: string
  recurrence?: EventRecurrence
  status: EventStatus
  /** Código curto usado no check-in por QR code. */
  checkInCode: string
}

export interface PublicRsvp {
  id: string
  eventId: string
  name: string
  email: string
  phone?: string
  createdAt: string
  // LGPD: consentimento explícito registrado com data/hora e versão do termo.
  consentGivenAt: string
  consentVersion: string
}

/** C2.3: `waiting` = na fila de espera (a promoção vira `confirmed`). */
export type RsvpStatus = 'confirmed' | 'cancelled' | 'waiting'

/** F5 — tipos de notificação da plataforma. */
export type NotificationType =
  | 'comentario'
  | 'curtida'
  | 'evento_interesse'
  | 'evento_proximidade'
  | 'chat'
  | 'interacao'

export interface NotificationItem {
  id: string
  type: NotificationType
  payload: Record<string, unknown>
  url: string
  readAt?: string
  createdAt: string
}

export interface Rsvp {
  id: string
  eventId: string
  memberId: string
  status: RsvpStatus
  createdAt: string
  updatedAt: string
  cancelledAt?: string
  checkedInAt?: string
}

export type EngagementEventType = 'check-in' | 'rsvp' | 'post' | 'interaction' | 'no-show'

export interface EngagementEvent {
  id: string
  memberId: string
  type: EngagementEventType
  occurredAt: string
  quantity?: number
  referenceId?: string
}

export type EngagementLevel = 'bronze' | 'prata' | 'ouro' | 'platina' | 'lider'

export interface EngagementLevelInfo {
  id: EngagementLevel
  label: string
  minPoints: number
  color: string
  nextLevel: { label: string; minPoints: number } | null
  progressToNext: number
}

export interface Session {
  token: string
  member: Member
}

export interface MapFilters {
  cities: string[]
  roles: MemberRole[]
  precision: MapPrecision | 'all'
  query: string
}

export interface LoginInput {
  email: string
  password: string
}

export interface OnboardingInput {
  name: string
  bio?: string
  avatarUrl?: string
  city: string
  state: string
  addressLabel?: string
  lat: number
  lng: number
  mapPrecision: MapPrecision
}

export interface GeocodingResult {
  label: string
  lat: number
  lng: number
  /** Bairro/subdistrito resolvido pelo provedor (opcional). */
  district?: string
  /** Cidade/município resolvido pelo provedor (opcional). */
  city?: string
  /** Sigla da UF (ex.: `BA`) derivada dos componentes do endereço (opcional). */
  state?: string
}

export interface AdminSummary {
  totalMembers: number
  totalPosts: number
  totalEvents: number
  totalRsvps: number
  topMilitants: Array<{ member: Member; points: number; level: EngagementLevel }>
  postsByAuthor: Array<{ name: string; posts: number }>
  membersByLevel: Array<{ level: string; count: number; color: string }>
}

/** Página de uma coleção paginada (posts, eventos, membros). */
export interface PaginatedItems<T> {
  items: T[]
  pagination: PaginationMeta
}

/** Detalhe público de um militante, exibido no diretório e no popup do mapa. */
export interface MemberProfile extends Omit<MemberSummary, "mapPrecision"> {
  /** Hierarquia: omitido na visualização do militante (perfil reduzido). */
  mapPrecision?: MapPrecision
  bio?: string
  joinedAt: string
  /** Canal de contato publicado pelo próprio militante (opcional). */
  contact?: string
  /** F1 — perfis sociais públicos (URLs https validadas pela API). */
  socialLinks?: SocialLinks
  /** F2 — áreas de interesse do militante (slugs do catálogo). */
  interests?: InterestArea[]
}

/** Denúncia de conteúdo (post ou comentário) feita por um usuário. */
export type ReportReason = 'spam' | 'violence' | 'misinformation' | 'privacy' | 'other'

export type ReportStatus = 'open' | 'resolved' | 'dismissed'

export interface ContentReport {
  id: string
  targetType: 'post' | 'comment'
  targetId: string
  reporterId: string
  reason: ReportReason
  details?: string
  status: ReportStatus
  createdAt: string
  resolvedAt?: string
  resolvedBy?: string
}

/** Registro de auditoria das ações administrativas sensíveis. */
export interface AuditEntry {
  id: string
  actorId: string
  actorName: string
  action: string
  targetType: string
  targetId: string
  createdAt: string
  details?: string
}

/** Convite listado na gestão da lista de inscritos de um evento. */
export interface EventAttendee {
  id: string
  name: string
  email?: string
  phone?: string
  source: 'member' | 'public'
  status: 'confirmed' | 'cancelled'
  registeredAt: string
  checkedInAt?: string
}

/** Preferências de notificação do usuário (LGPD:_push pode ser desativado). */
export interface NotificationPreferences {
  pushEnabled: boolean
  updatedAt: string
}

/** Dados exportados pelo titular (portabilidade LGPD). */
export interface PersonalDataExport {
  generatedAt: string
  member: Member
  posts: Post[]
  events: Event[]
  rsvps: Rsvp[]
  engagement: EngagementEvent[]
}

/** Métricas do painel admin com filtro de período. */
export interface AdminMetrics {
  from: string
  to: string
  rsvpByDay: Array<{ date: string; count: number }>
  memberGrowth: Array<{ date: string; count: number }>
  postsByDay: Array<{ date: string; count: number }>
}
