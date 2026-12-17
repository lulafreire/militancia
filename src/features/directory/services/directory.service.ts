import { z } from 'zod'
import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import {
  directoryMembersResponseSchema,
  memberInteractionSchema,
  memberProfileSchema,
} from '@/core/schemas'
import type {
  DirectoryMembersResponse,
  Member,
  MemberInteraction,
  MemberProfile,
  MemberRole,
  MemberSummary,
} from '@/core/types/domain'
import type { InteractionInput } from '@/core/types/domain'
import { loadMockDb } from '@/mocks/loadMockDb'

export interface DirectoryMembersQuery {
  page?: number
  pageSize?: number
  q?: string
  city?: string
  role?: MemberRole
}

export const DEFAULT_DIRECTORY_PAGE_SIZE = 12
export const MAX_DIRECTORY_PAGE_SIZE = 100

export function toMemberSummary(member: Member): MemberSummary {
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
  }
}

function normalizePositiveInteger(value: number | undefined, fallback: number, maximum?: number) {
  const normalized = Number.isInteger(value) && (value ?? 0) > 0 ? (value as number) : fallback
  return maximum ? Math.min(normalized, maximum) : normalized
}

function buildCityFacets(members: Member[]) {
  const facets = new Map<string, { city: string; state: string; count: number }>()

  for (const member of members) {
    const key = `${member.city}:${member.state}`
    const current = facets.get(key)
    facets.set(key, {
      city: member.city,
      state: member.state,
      count: (current?.count ?? 0) + 1,
    })
  }

  return [...facets.values()].sort(
    (left, right) =>
      left.city.localeCompare(right.city, 'pt-BR') || left.state.localeCompare(right.state),
  )
}

async function buildMockDirectoryResponse(
  query: DirectoryMembersQuery,
): Promise<DirectoryMembersResponse> {
  const mockDb = await loadMockDb()
  const page = normalizePositiveInteger(query.page, 1)
  const pageSize = normalizePositiveInteger(
    query.pageSize,
    DEFAULT_DIRECTORY_PAGE_SIZE,
    MAX_DIRECTORY_PAGE_SIZE,
  )
  const normalizedQuery = query.q?.trim().toLocaleLowerCase('pt-BR') ?? ''

  const filtered = mockDb.listMembers().filter((member) => {
    const matchesQuery =
      normalizedQuery.length === 0 ||
      member.name.toLocaleLowerCase('pt-BR').includes(normalizedQuery) ||
      member.city.toLocaleLowerCase('pt-BR').includes(normalizedQuery) ||
      (member.bio ?? '').toLocaleLowerCase('pt-BR').includes(normalizedQuery)
    const matchesCity = !query.city || member.city === query.city
    const matchesRole = !query.role || member.role === query.role
    return matchesQuery && matchesCity && matchesRole
  })

  const start = (page - 1) * pageSize
  const items = filtered.slice(start, start + pageSize).map(toMemberSummary)

  return {
    items,
    pagination: {
      page,
      pageSize,
      total: filtered.length,
      totalPages: Math.ceil(filtered.length / pageSize),
    },
    facets: {
      cities: buildCityFacets(mockDb.listMembers()),
    },
  }
}

export async function fetchDirectoryMembers(
  query: DirectoryMembersQuery = {},
): Promise<DirectoryMembersResponse> {
  if (appConfig.useMocks) {
    await delay(160)
    return buildMockDirectoryResponse(query)
  }

  const page = normalizePositiveInteger(query.page, 1)
  const pageSize = normalizePositiveInteger(
    query.pageSize,
    DEFAULT_DIRECTORY_PAGE_SIZE,
    MAX_DIRECTORY_PAGE_SIZE,
  )

  const { data } = await apiClient.get('/members', {
    params: {
      page,
      pageSize,
      ...(query.q?.trim() ? { q: query.q.trim() } : {}),
      ...(query.city ? { city: query.city } : {}),
      ...(query.role ? { role: query.role } : {}),
    },
  })

  return directoryMembersResponseSchema.parse(data)
}

/** Detalhe público de um militante (página de perfil do diretório). */
export async function fetchMemberProfile(memberId: string): Promise<MemberProfile> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(140)
    const profile = mockDb.getMemberProfile(memberId)
    if (!profile) throw new Error('Militante não encontrado')
    return profile
  }
  const { data } = await apiClient.get(`/members/${memberId}`)
  return memberProfileSchema.parse(data)
}

/** F3 — histórico de interações da organização com o militante (admin). */
export async function fetchMemberInteractions(memberId: string): Promise<MemberInteraction[]> {
  if (appConfig.useMocks) {
    // O mock não tem histórico de interações (funcionalidade nova da F3).
    await delay(120)
    return []
  }
  const { data } = await apiClient.get(`/members/${memberId}/interactions`)
  return z.array(memberInteractionSchema).parse(data)
}

/** F3 — registra uma interação da organização com o militante (admin). */
export async function createMemberInteraction(
  memberId: string,
  input: InteractionInput,
): Promise<MemberInteraction> {
  if (appConfig.useMocks) {
    await delay(160)
    return {
      id: `mock-${Date.now()}`,
      adminName: 'Administração (demonstração)',
      memberId,
      type: input.type,
      ...(input.notes ? { notes: input.notes } : {}),
      occurredAt: input.occurredAt ?? new Date().toISOString(),
    }
  }
  const { data } = await apiClient.post(`/members/${memberId}/interactions`, input)
  return memberInteractionSchema.parse(data)
}
