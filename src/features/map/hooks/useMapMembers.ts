import { useQuery } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'
import { fetchMapMembers, type MapBounds } from '../services/memberMap.service'

export const mapKeys = {
  all: ['members'] as const,
  map: (bounds?: MapBounds) => ['members', 'map', bounds ?? 'all'] as const,
}

/**
 * Militantes exibidos no mapa.
 * Quando `bounds` é informado, apenas os pontos da área visível são buscados.
 */
export function useMapMembers(bounds?: MapBounds, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: mapKeys.map(bounds),
    queryFn: () => fetchMapMembers(bounds),
    enabled: options?.enabled ?? true,
    staleTime: appConfig.query.staleTimeMs,
    placeholderData: (previous) => previous,
  })
}
