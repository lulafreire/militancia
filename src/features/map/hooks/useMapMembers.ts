import { useQuery } from '@tanstack/react-query'
import { appConfig } from '@/core/config/appConfig'
import { fetchMapMembers } from '../services/memberMap.service'

export const mapKeys = {
  all: ['members'] as const,
  map: ['members', 'map'] as const,
}

export function useMapMembers() {
  return useQuery({
    queryKey: mapKeys.map,
    queryFn: fetchMapMembers,
    staleTime: appConfig.query.staleTimeMs,
  })
}
