// Tipos de domínio do app (validados pelos schemas zod em core/schemas).

export type MemberRole = 'militante' | 'coordenador' | 'admin'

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

export interface Post {
  id: string
  authorId: string
  content: string
  imageUrls?: string[]
  likes: number
  likedByMe: boolean
  comments: PostComment[]
  createdAt: string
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
  capacity: number
  rsvpCount: number
  publicToken: string
  checkedIn: boolean
  hasRsvp: boolean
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

export interface Rsvp {
  eventId: string
  memberId: string
  createdAt: string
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
