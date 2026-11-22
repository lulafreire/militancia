import type { StyleSpecification } from 'maplibre-gl'

// Configuração central do app. Todo valor que muda por partido/ambiente fica aqui.
export type TileProvider = 'osm' | 'maptiler'

const env = import.meta.env

interface MockEnv {
  VITE_USE_MOCKS?: string
  VITE_API_BASE_URL?: string
  MODE?: string
}

// Mocks são o padrão quando não há backend configurado (demo/preview), em dev e em testes.
export function resolveUseMocks(env: MockEnv): boolean {
  return (
    env.VITE_USE_MOCKS === 'true' ||
    env.MODE === 'test' ||
    (env.VITE_USE_MOCKS === undefined && env.VITE_API_BASE_URL === undefined)
  )
}

export const appConfig = {
  appName: 'Militância Conectada',
  partyName: env.VITE_PARTY_NAME ?? 'Partido da Militância Popular',
  partyShortName: 'PMP',
  logoUrl: '/icons/icon-192.png',
  supportEmail: 'contato@militancia.example.org',
  officialLinks: {
    site: 'https://militancia.example.org',
    instagram: 'https://instagram.com/militancia',
    youtube: 'https://youtube.com/@militancia',
    whatsapp: 'https://wa.me/5511999990000',
  },
  colors: {
    primary: '#C62828',
    secondary: '#F9A825',
  },
  // Modo mock: serviços locais em memória, sem backend (usado em dev/demonstração).
  // Padrão: mocks quando VITE_USE_MOCKS=true, em testes, ou quando nenhuma API foi
  // configurada (build/preview de demonstração). Basta definir VITE_USE_MOCKS=false
  // (ou VITE_API_BASE_URL) para usar a API real.
  useMocks: resolveUseMocks(env),
  apiBaseUrl: env.VITE_API_BASE_URL ?? 'http://localhost:8080/api',
  tileProvider: (env.VITE_TILE_PROVIDER as TileProvider | undefined) ?? 'osm',
  maptilerKey: env.VITE_MAPTILER_KEY ?? '',
  map: {
    // Centro inicial: Brasil
    initialLongitude: -52.5,
    initialLatitude: -14.5,
    initialZoom: 3.6,
    brazilBounds: [
      [-74.5, -34.5],
      [-32.0, 6.0],
    ] as [[number, number], [number, number]],
    minZoom: 2.5,
    maxZoom: 18,
    clusterRadius: 60,
    clusterMaxZoom: 15,
  },
  geolocation: {
    defaultTimeoutMs: 10_000,
  },
  push: {
    vapidPublicKey: env.VITE_VAPID_PUBLIC_KEY ?? '',
  },
  share: {
    siteName: 'Militância Conectada',
  },
  query: {
    staleTimeMs: 30_000,
    retry: 1,
  },
} as const

// Estilo base do mapa. OSM não exige chave; MapTiler é opcional via VITE_MAPTILER_KEY.
export function getMapStyle(): StyleSpecification | string {
  if (appConfig.tileProvider === 'maptiler' && appConfig.maptilerKey) {
    return `https://api.maptiler.com/maps/streets-v2/style.json?key=${appConfig.maptilerKey}`
  }
  return {
    version: 8,
    sources: {
      osm: {
        type: 'raster',
        tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
  }
}
