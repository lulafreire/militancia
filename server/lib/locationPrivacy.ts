import type { MapMember, Member } from '../../src/core/types/domain.js'

interface Coordinates {
  lat: number
  lng: number
}

// Centroides aproximados das capitais usadas quando a precisão é "district".
const CITY_CENTROIDS: Record<string, Coordinates> = {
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

// Centroides aproximados dos estados (região central).
const STATE_CENTROIDS: Record<string, Coordinates> = {
  AC: { lat: -9.0, lng: -68.0 }, AL: { lat: -9.6, lng: -36.6 }, AP: { lat: 1.0, lng: -51.5 },
  AM: { lat: -4.5, lng: -63.0 }, BA: { lat: -12.5, lng: -41.5 }, CE: { lat: -5.5, lng: -39.5 },
  DF: { lat: -15.8, lng: -47.9 }, ES: { lat: -20.5, lng: -40.8 }, GO: { lat: -16.0, lng: -49.5 },
  MA: { lat: -5.0, lng: -45.0 }, MT: { lat: -14.0, lng: -56.0 }, MS: { lat: -20.5, lng: -54.5 },
  MG: { lat: -18.5, lng: -44.5 }, PA: { lat: -4.0, lng: -52.0 }, PB: { lat: -7.2, lng: -36.5 },
  PR: { lat: -25.5, lng: -51.5 }, PE: { lat: -8.5, lng: -37.5 }, PI: { lat: -7.5, lng: -43.0 },
  RJ: { lat: -22.5, lng: -43.5 }, RN: { lat: -5.8, lng: -36.5 }, RS: { lat: -29.5, lng: -53.0 },
  RO: { lat: -11.0, lng: -64.0 }, RR: { lat: 2.5, lng: -61.0 }, SC: { lat: -27.5, lng: -50.5 },
  SP: { lat: -22.5, lng: -48.5 }, SE: { lat: -10.5, lng: -37.5 }, TO: { lat: -10.0, lng: -48.5 },
}

// Último fallback: centro aproximado do país. Nunca usamos o ponto exato do militante.
const BRAZIL_CENTROID: Coordinates = { lat: -14.235, lng: -51.9253 }

// Faixas de deslocamento determinístico (em km).
const APPROX_DISTANCE_KM = { min: 0.9, max: 1.1 }
const DISTRICT_DISTANCE_KM = { min: 0.25, max: 0.5 }

const EARTH_RADIUS_KM = 6371

// Hash determinístico simples: mesma pessoa → mesmo deslocamento (sem "pular" no mapa).
function hashToUnit(seed: string): number {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) / 0xffffffff
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

function toDegrees(radians: number): number {
  return (radians * 180) / Math.PI
}

function normalizeLongitude(lng: number): number {
  return ((((lng + 180) % 360) + 360) % 360) - 180
}

function offsetByBearing(
  base: Coordinates,
  distanceKm: number,
  bearingRadians: number,
): Coordinates {
  const baseLat = toRadians(base.lat)
  const baseLng = toRadians(base.lng)
  const angularDistance = distanceKm / EARTH_RADIUS_KM

  const lat = Math.asin(
    Math.sin(baseLat) * Math.cos(angularDistance) +
      Math.cos(baseLat) * Math.sin(angularDistance) * Math.cos(bearingRadians),
  )
  const lng =
    baseLng +
    Math.atan2(
      Math.sin(bearingRadians) * Math.sin(angularDistance) * Math.cos(baseLat),
      Math.cos(angularDistance) - Math.sin(baseLat) * Math.sin(lat),
    )

  return { lat: toDegrees(lat), lng: normalizeLongitude(toDegrees(lng)) }
}

function deterministicDistance(range: { min: number; max: number }, seed: string): number {
  return range.min + hashToUnit(seed) * (range.max - range.min)
}

function deterministicBearing(seed: string): number {
  return hashToUnit(seed) * Math.PI * 2
}

function resolveDistrictBase(member: Member): Coordinates {
  // E6 — o bairro deve ficar NO BAIRRO: usa o ponto real do militante como base
  // (o centroide da capital/estado colocava o marcador a centenas de km para
  // quem mora no interior). O centroide permanece apenas como fallback para
  // membros sem coordenadas — e esses nem aparecem no mapa (lat IS NOT NULL).
  if (typeof member.lat === 'number' && typeof member.lng === 'number') {
    return { lat: member.lat, lng: member.lng }
  }
  const city = CITY_CENTROIDS[member.city.trim()]
  if (city) return city

  const state = STATE_CENTROIDS[member.state.trim().toUpperCase()]
  if (state) return state

  return BRAZIL_CENTROID
}

/**
 * LGPD: aplica o mascaramento de privacidade do mapa com base na precisão escolhida
 * pelo militante. É a fonte da verdade do mascaramento (o front faz apenas defesa em
 * profundidade).
 *
 * - `exact`: devolve coordenadas reais, `coordinatesObfuscated: false`
 * - `district`: centroide da cidade/estado/país + deslocamento mínimo 0.25–0.5 km,
 *   `coordinatesObfuscated: true`
 * - `approx`: desloca ~0.9–1.1 km ao redor do ponto real, `coordinatesObfuscated: true`
 *
 * O deslocamento é determinístico via hash (FNV-1a) da semente
 * `${member.id}:<modo>:<distance|bearing>`, garantindo que o mesmo militante sempre
 * apareça no mesmo ponto no mapa.
 */
export function applyMapPrecision(member: Member): MapMember {
  if (member.mapPrecision === 'exact') {
    return { ...member, coordinatesObfuscated: false }
  }

  if (member.mapPrecision === 'district') {
    const base = resolveDistrictBase(member)
    const offset = offsetByBearing(
      base,
      deterministicDistance(DISTRICT_DISTANCE_KM, `${member.id}:district:distance`),
      deterministicBearing(`${member.id}:district:bearing`),
    )
    return {
      ...member,
      lat: offset.lat,
      lng: offset.lng,
      coordinatesObfuscated: true,
    }
  }

  // "approx": desloca ~1 km ao redor do ponto real (nunca do centroide da cidade).
  const offset = offsetByBearing(
    { lat: member.lat, lng: member.lng },
    deterministicDistance(APPROX_DISTANCE_KM, `${member.id}:approx:distance`),
    deterministicBearing(`${member.id}:approx:bearing`),
  )
  return {
    ...member,
    lat: offset.lat,
    lng: offset.lng,
    coordinatesObfuscated: true,
  }
}
