import axios from 'axios'
import { appConfig } from '@/core/config/appConfig'
import { delay } from '@/core/services/api.client'
import type { GeocodingResult } from '@/core/types/domain'

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org'

interface NominatimPlace {
  display_name: string
  lat: string
  lon: string
}

async function searchNominatim(query: string): Promise<GeocodingResult[]> {
  const { data } = await axios.get<NominatimPlace[]>(`${NOMINATIM_URL}/search`, {
    params: {
      q: query,
      format: 'jsonv2',
      countrycodes: 'br',
      limit: 5,
      'accept-language': 'pt-BR',
    },
    timeout: 10_000,
  })
  return data.map((place) => ({
    label: place.display_name,
    lat: Number(place.lat),
    lng: Number(place.lon),
  }))
}

async function reverseNominatim(lat: number, lng: number): Promise<string | null> {
  const { data } = await axios.get<{ display_name?: string }>(`${NOMINATIM_URL}/reverse`, {
    params: { lat, lon: lng, format: 'jsonv2', 'accept-language': 'pt-BR' },
    timeout: 10_000,
  })
  return data.display_name ?? null
}

// Busca de endereço (Nominatim/OSM, sem chave de API).
export async function searchAddress(query: string): Promise<GeocodingResult[]> {
  const trimmed = query.trim()
  if (trimmed.length < 3) return []

  if (appConfig.useMocks) {
    await delay(120)
    const q = trimmed.toLowerCase()
    return MOCK_PLACES.filter(
      (place) => place.label.toLowerCase().includes(q) || place.city.toLowerCase().includes(q),
    ).map(({ city: _city, ...result }) => result)
  }

  return searchNominatim(trimmed)
}

export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  if (appConfig.useMocks) {
    await delay(100)
    return `Local selecionado (${lat.toFixed(3)}, ${lng.toFixed(3)})`
  }
  return reverseNominatim(lat, lng)
}

interface MockPlace extends GeocodingResult {
  city: string
}

const MOCK_PLACES: MockPlace[] = [
  {
    label: 'Praça da Sé, Sé, São Paulo - SP',
    city: 'São Paulo',
    lat: -23.5505,
    lng: -46.6333,
  },
  {
    label: 'Avenida Paulista, Bela Vista, São Paulo - SP',
    city: 'São Paulo',
    lat: -23.5613,
    lng: -46.6559,
  },
  {
    label: 'Cinelandia, Centro, Rio de Janeiro - RJ',
    city: 'Rio de Janeiro',
    lat: -22.911,
    lng: -43.1769,
  },
  {
    label: 'Praça da Liberdade, Savassi, Belo Horizonte - MG',
    city: 'Belo Horizonte',
    lat: -19.9319,
    lng: -43.9385,
  },
  {
    label: 'Pelourinho, Centro Histórico, Salvador - BA',
    city: 'Salvador',
    lat: -12.9718,
    lng: -38.5011,
  },
  {
    label: 'Marco Zero, Recife Antigo, Recife - PE',
    city: 'Recife',
    lat: -8.0631,
    lng: -34.8711,
  },
  {
    label: 'Praça do Ferreira, Centro, Fortaleza - CE',
    city: 'Fortaleza',
    lat: -3.7275,
    lng: -38.5274,
  },
  {
    label: 'Praça Tiradentes, Centro, Curitiba - PR',
    city: 'Curitiba',
    lat: -25.4296,
    lng: -49.2719,
  },
  {
    label: 'Praça da Matriz, Centro Histórico, Porto Alegre - RS',
    city: 'Porto Alegre',
    lat: -30.0346,
    lng: -51.2177,
  },
  {
    label: 'Esplanada dos Ministérios, Brasília - DF',
    city: 'Brasília',
    lat: -15.7998,
    lng: -47.8645,
  },
]
