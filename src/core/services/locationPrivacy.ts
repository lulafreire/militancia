import type { MapMember, Member } from '@/core/types/domain'

// Centroides aproximados das capitais usados no modo mock (e como fallback).
const CITY_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  'São Paulo': { lat: -23.5505, lng: -46.6333 },
  'Rio de Janeiro': { lat: -22.9068, lng: -43.1729 },
  'Belo Horizonte': { lat: -19.9167, lng: -43.9345 },
  Salvador: { lat: -12.9777, lng: -38.5016 },
  Recife: { lat: -8.0476, lng: -34.877 },
  Fortaleza: { lat: -3.7319, lng: -38.5267 },
  Curitiba: { lat: -25.4284, lng: -49.2733 },
  'Porto Alegre': { lat: -30.0346, lng: -51.2177 },
  Brasília: { lat: -15.7939, lng: -47.8828 },
  Manaus: { lat: -3.119, lng: -60.0217 },
  Belém: { lat: -1.4558, lng: -48.4902 },
}

// Hash determinístico simples: mesma pessoa → mesmo deslocamento (sem "pular" no mapa).
function hashToUnit(seed: string): number {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) / 0xffffffff
}

// LGPD: a precisão exibida é escolhida pelo próprio militante. O backend é a
// fonte da verdade do mascaramento; aqui replicamos a regra apenas para o modo mock
// (e como proteção defensiva caso a API envie coordenadas indevidas).
export function applyMapPrecision(member: Member): MapMember {
  if (member.mapPrecision === 'exact') {
    return { ...member, coordinatesObfuscated: false }
  }

  const centroid = CITY_CENTROIDS[member.city] ?? { lat: member.lat, lng: member.lng }

  if (member.mapPrecision === 'district') {
    return {
      ...member,
      lat: centroid.lat,
      lng: centroid.lng,
      coordinatesObfuscated: true,
    }
  }

  const jitterLat = (hashToUnit(`${member.id}:lat`) - 0.5) * 0.02
  const jitterLng = (hashToUnit(`${member.id}:lng`) - 0.5) * 0.02
  return {
    ...member,
    lat: centroid.lat + jitterLat,
    lng: centroid.lng + jitterLng,
    coordinatesObfuscated: true,
  }
}
