import { z } from 'zod'
import { appConfig } from '@/core/config/appConfig'
import { apiClient, delay } from '@/core/services/api.client'
import { applyMapPrecision } from '@/core/services/locationPrivacy'
import { memberSchema } from '@/core/schemas'
import type { MapMember } from '@/core/types/domain'
import { mockDb } from '@/mocks/db'
import { membersSeed } from '@/mocks/data/members'

const mapMemberSchema = memberSchema.extend({ coordinatesObfuscated: z.boolean() })
const mapMemberListSchema = z.array(mapMemberSchema)

// Busca os militantes para o mapa. Em modo real, o backend já entrega as
// coordenadas mascaradas; o frontend só aplica a regra como defesa em profundidade.
export async function fetchMapMembers(): Promise<MapMember[]> {
  if (appConfig.useMocks) {
    await delay(180)
    return mockDb.listMembers().map(applyMapPrecision)
  }
  const { data } = await apiClient.get('/members/map')
  return mapMemberListSchema.parse(data)
}

// Gera pontos sintéticos espalhados pelo Brasil para testar a performance
// do cluster com 500+ marcadores (não exibidos em produção).
export function generatePerformanceMembers(count: number): MapMember[] {
  const cities = Array.from(new Set(membersSeed.map((member) => member.city)))
  const synthetic: MapMember[] = []

  for (let index = 0; index < count; index += 1) {
    const lat = -30 + ((index * 37) % 350) / 10
    const lng = -70 + ((index * 61) % 380) / 10
    const city = cities[index % cities.length]
    const state = membersSeed.find((member) => member.city === city)?.state ?? 'SP'

    synthetic.push({
      id: `perf-${index}`,
      name: `Militante Teste ${String(index + 1).padStart(3, '0')}`,
      email: `teste${index}@militancia.org`,
      role: 'militante',
      city,
      state,
      lat,
      lng,
      mapPrecision: 'exact',
      engagementPoints: (index * 13) % 500,
      bio: 'Ponto sintético para teste de performance do agrupamento.',
      joinedAt: '2025-01-01T12:00:00.000Z',
      onboardingCompleted: true,
      coordinatesObfuscated: false,
    })
  }

  return synthetic
}
