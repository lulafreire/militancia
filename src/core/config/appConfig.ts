import type { StyleSpecification } from 'maplibre-gl'
import { z } from 'zod'

// Versão do package.json, injetada pelo `define` do Vite (vite.config.ts).
// A declaração ambient vive AQUI (e não só em vite-env.d.ts) porque projetos
// sem `src` no include (tsconfig.node/integration/server) também compilam este
// arquivo via import transitive — e lá o vite-env.d.ts não existe.
declare const __APP_VERSION__: string

// Configuração central do app. Todo valor que muda por partido/ambiente fica aqui.
export type TileProvider = 'osm' | 'maptiler'

interface MockEnv {
  VITE_USE_MOCKS?: string
  VITE_API_BASE_URL?: string
  MODE?: string
}
// Mocks são o padrão quando não há backend configurado (demo/preview), em dev e em testes.
// VITE_USE_MOCKS tem precedência explícita em dev/produção: true força mocks; false força API real.
// Testes sempre usam mocks para não depender de um backend local.
export function resolveUseMocks(env: MockEnv): boolean {
  if (env.MODE === 'test') return true
  if (env.VITE_USE_MOCKS === 'true') return true
  if (env.VITE_USE_MOCKS === 'false') return false
  return env.VITE_API_BASE_URL === undefined
}

function normalizeEnvValue(value: unknown): unknown {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

function isAbsoluteHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value)
    return protocol === 'http:' || protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * URL base da API.
 *
 * Aceita uma URL absoluta (desenvolvimento com a API em outra origem) ou um caminho
 * relativo iniciado por `/`. Em produção usamos `/api`: a API responde no mesmo domínio do
 * front, o que dispensa CORS e permite cookie de sessão `SameSite=Lax` (ADR 0004).
 */
const apiBaseUrlSchema = z
  .string()
  .refine((value) => value.startsWith('/') || isAbsoluteHttpUrl(value), {
    message: 'deve ser uma URL absoluta (http/https) ou um caminho relativo iniciado por "/"',
  })

// Valida as variáveis no startup. Falhar cedo evita descobrir uma URL errada só na primeira
// requisição (e deixa a mensagem clara no overlay do Vite).
export const envSchema = z
  .object({
    MODE: z.string().optional(),
    VITE_USE_MOCKS: z.preprocess(normalizeEnvValue, z.enum(['true', 'false']).optional()),
    VITE_API_BASE_URL: z.preprocess(normalizeEnvValue, apiBaseUrlSchema.optional()),
    VITE_PARTY_NAME: z.preprocess(normalizeEnvValue, z.string().min(1).optional()),
    VITE_TILE_PROVIDER: z.preprocess(normalizeEnvValue, z.enum(['osm', 'maptiler']).optional()),
    VITE_MAPTILER_KEY: z.preprocess(normalizeEnvValue, z.string().optional()),
    VITE_VAPID_PUBLIC_KEY: z.preprocess(normalizeEnvValue, z.string().optional()),
    VITE_SENTRY_DSN: z.preprocess(normalizeEnvValue, z.string().optional()),
    VITE_SENTRY_ENVIRONMENT: z.preprocess(normalizeEnvValue, z.string().optional()),
    VITE_SENTRY_TRACES_SAMPLE_RATE: z.preprocess(
      normalizeEnvValue,
      z.coerce.number().min(0).max(1).optional(),
    ),
    VITE_SITE_URL: z.preprocess(normalizeEnvValue, z.string().url().optional()),
  })
  .superRefine((value, ctx) => {
    if (value.VITE_TILE_PROVIDER === 'maptiler' && !value.VITE_MAPTILER_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['VITE_MAPTILER_KEY'],
        message: 'obrigatória quando VITE_TILE_PROVIDER=maptiler',
      })
    }
  })

export type AppEnv = z.infer<typeof envSchema>

export function parseEnv(input: Record<string, unknown>): AppEnv {
  const result = envSchema.safeParse(input)
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'ambiente'}: ${issue.message}`)
      .join('; ')
    throw new Error(
      `Configuração de ambiente inválida: ${details}. Revise .env.local ou .env.[mode].local ` +
        '(veja .env.example e o README).',
    )
  }
  return result.data
}

const env = parseEnv(import.meta.env)

export const appConfig = {
  appName: 'Militância Conectada',
  /** Versão do package.json (injetada pelo Vite; exibida no login). */
  appVersion: __APP_VERSION__,
  // Identificação exibida abaixo do nome do app (cabeçalho, login, cadastro).
  // A ligação com um partido ainda não está confirmada — por isso a inscrição
  // neutra da rede, não o nome de uma legenda partidária.
  partyName: env.VITE_PARTY_NAME ?? 'Rede de Mobilização Popular',
  partyShortName: 'RMP',
  // Controlador dos dados pessoais (LGPD, art. 5º, VII): enquanto a titularidade
  // partidária não está confirmada, o responsável é o titular do projeto.
  dataControllerName: 'Luiz Alberto Freire de Oliveira',
  logoUrl: '/icons/icon-192.png',
  // E-mail de contato do titular, no domínio **apex** (e não no subdomínio
  // `militancia.lulafreire.com.br`): esse subdomínio é um CNAME para a Vercel e
  // um CNAME não pode ter registro MX — o endereço `contato@militancia…` não
  // receberia e-mail algum. O apex é o único que pode receber (é lá que fica o
  // MX de entrada; ver README → E-mail transacional (Resend)).
  supportEmail: 'contato@lulafreire.com.br',
  officialLinks: {
    site: 'https://militancia.lulafreire.com.br',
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
  tileProvider: env.VITE_TILE_PROVIDER ?? 'osm',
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
  geocoding: {
    cacheTtlMs: 5 * 60 * 1000,
    maxCachedQueries: 50,
    minRequestIntervalMs: 1_000,
  },
  push: {
    vapidPublicKey: env.VITE_VAPID_PUBLIC_KEY ?? '',
  },
  observability: {
    sentryDsn: env.VITE_SENTRY_DSN ?? '',
    sentryEnvironment: env.VITE_SENTRY_ENVIRONMENT ?? env.MODE ?? 'production',
    sentryTracesSampleRate: env.VITE_SENTRY_TRACES_SAMPLE_RATE ?? 0,
    /** URLs canônicas usadas em sitemap.xml, robots.txt e Open Graph. */
    siteUrl: (env.VITE_SITE_URL ?? 'https://militancia.lulafreire.com.br').replace(/\/$/, ''),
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
