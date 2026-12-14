import { z } from 'zod'
import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { applyMapPrecision } from '@/core/services/locationPrivacy'
import { memberSchema } from '@/core/schemas'
import type { MapMember } from '@/core/types/domain'
import { loadMockDb } from '@/mocks/loadMockDb'

const mapMemberSchema = memberSchema
  .extend({ coordinatesObfuscated: z.boolean() })
  .refine(
    (member) => member.mapPrecision === 'exact' || member.coordinatesObfuscated,
    'Coordenadas protegidas devem ser marcadas como ofuscadas',
  )
const mapMemberListSchema = z.array(mapMemberSchema)

/** Retângulo da área visível (west, south, east, north). */
export interface MapBounds {
  west: number
  south: number
  east: number
  north: number
}

export function isInsideBounds(member: MapMember, bounds: MapBounds): boolean {
  return (
    member.lng >= bounds.west &&
    member.lng <= bounds.east &&
    member.lat >= bounds.south &&
    member.lat <= bounds.north
  )
}

/**
 * Busca os militantes para o mapa. Em modo real, o backend já entrega as
 * coordenadas mascaradas; o frontend só aplica a regra como defesa em profundidade.
 *
 * Com `bounds` informado, o backend devolve apenas os pontos da área visível
 * (P1-06: o mapa não deve carregar o Brasil inteiro em cada movimento).
 */
export async function fetchMapMembers(bounds?: MapBounds): Promise<MapMember[]> {
  if (appConfig.useMocks) {
    const mockDb = await loadMockDb()
    await delay(180)
    const all = mockDb.listMembers().map(applyMapPrecision)
    if (!bounds) return all
    return all.filter((member) => isInsideBounds(member, bounds))
  }
  const { data } = await apiClient.get('/members/map', {
    ...(bounds
      ? {
          params: {
            west: bounds.west,
            south: bounds.south,
            east: bounds.east,
            north: bounds.north,
          },
        }
      : {}),
  })
  return mapMemberListSchema.parse(data)
}

