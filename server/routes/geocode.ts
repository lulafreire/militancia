import { parseEnv } from '../lib/env.js'
import { json, validationErrorResponse } from '../lib/http.js'
import { validateAccessToken } from '../lib/auth.js'
import type { RouteContext } from '../lib/types.js'
import { getPool, query } from '../lib/db.js'
import { logger } from '../lib/logger.js'

/**
 * Proxy de geocodificação (sprint C6 / P2-06).
 *
 * O browser **nunca** fala com o provedor (a CSP nem permite): ele chama
 * `GET /geocode/search` autenticado, e este handler aplica, na ordem:
 *
 * 1. **Cache compartilhado** — tabela `geocode_cache` (comum a todas as instâncias
 *    serverless); TTL de 7 dias.
 * 2. **Rate limit por membro** — janela deslizante em memória (30 req/min por
 *    instância; aproximação: serverless distribui instâncias, o cache absorve o
 *    volume repetido).
 * 3. **Política do provedor (Nominatim)** — `User-Agent` identificável, chamadas
 *    serializadas com no máximo 1 req/s por instância, `accept-language=pt-BR`,
 *    timeout e falha explícita (`503`).
 *
 * O front (`geocoding.service.ts`) já faz o throttle próprio de 1 req/s e o cache
 * local de 5 min — este handler é a segunda barreira e a fonte compartilhada.
 */

const DEFAULT_PROVIDER_URL = 'https://nominatim.openstreetmap.org/search'

/** Identificação exigida pela política de uso do Nominatim. */
const PROVIDER_USER_AGENT =
  'MilitanciaConectada/1.0 (+https://militancia.lulafreire.com.br; contato@lulafreire.com.br)'

/** TTL do cache compartilhado (endereços mudam raramente). */
const CACHE_TTL_SQL = "interval '7 days'"

/** Limite do endpoint por membro (janela deslizante de 60 s, por instância). */
const RATE_LIMIT_MAX = 30
const RATE_LIMIT_WINDOW_MS = 60_000

/** Piso entre chamadas ao provedor — política do Nominatim: no máximo 1 req/s. */
const PROVIDER_MIN_INTERVAL_MS = 1_100

/** Timeout de cada chamada ao provedor. */
const PROVIDER_TIMEOUT_MS = 8_000

/** Resultado do contrato (`GeocodingResult`). */
interface GeocodeResult {
  label: string
  lat: number
  lng: number
}

/** Linha do cache compartilhado. */
interface CacheRow {
  results: unknown
}

/** Identifica o membro logado a partir do token de acesso. */
async function currentMemberId(context: RouteContext): Promise<string | null> {
  const authHeader = context.request.headers.get('authorization') ?? ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!bearer) return null
  return validateAccessToken(bearer)
}

/** Erro 503 padronizado (banco não configurado). */
function databaseUnavailable(): Response {
  return json({ status: 'error', issues: ['DATABASE_URL não configurada'] }, 503)
}

// ---------------------------------------------------------------------------
// Rate limit (janela deslizante em memória, por membro)
// ---------------------------------------------------------------------------

/** memberId → timestamps das requisições dentro da janela. */
const janelaPorMembro = new Map<string, number[]>()

/** Limpa o estado do rate limit; usado em testes. */
export function resetGeocodeRateLimit(): void {
  janelaPorMembro.clear()
}

function dentroDoLimite(memberId: string): boolean {
  const agora = Date.now()
  const janela = (janelaPorMembro.get(memberId) ?? []).filter(
    (quando) => agora - quando < RATE_LIMIT_WINDOW_MS,
  )
  if (janela.length >= RATE_LIMIT_MAX) {
    janelaPorMembro.set(memberId, janela)
    return false
  }
  janela.push(agora)
  janelaPorMembro.set(memberId, janela)
  return true
}

// ---------------------------------------------------------------------------
// Provedor — chamadas serializadas (política do Nominatim: máx. 1 req/s)
// ---------------------------------------------------------------------------

let filaDoProvedor: Promise<unknown> = Promise.resolve()
let ultimoProvedorEm = 0

function aguardarProvedor(): Promise<void> {
  const resultado = filaDoProvedor.then(async () => {
    const espera = Math.max(0, PROVIDER_MIN_INTERVAL_MS - (Date.now() - ultimoProvedorEm))
    if (espera > 0) await new Promise((resolve) => setTimeout(resolve, espera))
    ultimoProvedorEm = Date.now()
  })
  filaDoProvedor = resultado.catch(() => undefined)
  return resultado
}

/** Consulta o provedor e mapeia para o contrato; falha vira exceção (→ `503`). */
async function consultarProvedor(
  consulta: string,
  limite: number,
  providerUrl: string,
): Promise<GeocodeResult[]> {
  await aguardarProvedor()

  const url = new URL(providerUrl)
  url.searchParams.set('q', consulta)
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('limit', String(limite))
  url.searchParams.set('addressdetails', '0')
  url.searchParams.set('accept-language', 'pt-BR')

  const response = await fetch(url, {
    headers: { 'User-Agent': PROVIDER_USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  })
  if (!response.ok) {
    throw new Error(`provedor respondeu ${response.status}`)
  }

  const brutos = (await response.json()) as Array<{
    display_name?: unknown
    lat?: unknown
    lon?: unknown
  }>
  if (!Array.isArray(brutos)) {
    throw new Error('provedor respondeu um formato inesperado')
  }

  const resultados: GeocodeResult[] = []
  for (const item of brutos) {
    const lat = Number(item.lat)
    const lng = Number(item.lon)
    if (typeof item.display_name !== 'string' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
      continue
    }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) continue
    resultados.push({ label: item.display_name, lat, lng })
    if (resultados.length >= limite) break
  }
  return resultados
}

/** Consulta o Nominatim reverso e devolve o endereço textual. */
async function consultarProvedorReverso(lat: number, lng: number, providerUrl: string): Promise<string> {
  await aguardarProvedor()

  const url = new URL(providerUrl.replace(/\/search$/, '/reverse'))
  url.searchParams.set('lat', String(lat))
  url.searchParams.set('lon', String(lng))
  url.searchParams.set('format', 'jsonv2')
  url.searchParams.set('accept-language', 'pt-BR')

  const response = await fetch(url, {
    headers: { 'User-Agent': PROVIDER_USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  })
  if (!response.ok) {
    throw new Error(`provedor respondeu ${response.status}`)
  }

  const dados = (await response.json()) as { display_name?: unknown }
  if (typeof dados.display_name !== 'string' || dados.display_name.trim() === '') {
    throw new Error('provedor não resolveu o endereço')
  }
  return dados.display_name
}

// ---------------------------------------------------------------------------
// Cache compartilhado
// ---------------------------------------------------------------------------

async function lerCacheReverso(chave: string): Promise<{ label: string } | null> {
  const rows = await query<{ label: string }>(
    `SELECT results->>'label' AS label FROM geocode_cache WHERE cache_key = $1 AND expires_at > now()`,
    [chave],
  )
  return rows[0]?.label ? { label: rows[0].label } : null
}

async function gravarCacheReverso(chave: string, label: string): Promise<void> {
  await query(
    `INSERT INTO geocode_cache (cache_key, results, expires_at)
     VALUES ($1, jsonb_build_object('label', $2::text), now() + ${CACHE_TTL_SQL})
     ON CONFLICT (cache_key) DO UPDATE
        SET results = jsonb_build_object('label', $2::text),
            created_at = now(),
            expires_at = EXCLUDED.expires_at`,
    [chave, label],
  )
  await query(`DELETE FROM geocode_cache WHERE expires_at < now()`)
}

function chaveDeCache(consulta: string, limite: number): string {
  return `${consulta.toLocaleLowerCase('pt-BR')}|${limite}`
}

async function lerCache(chave: string): Promise<GeocodeResult[] | null> {
  const rows = await query<CacheRow>(
    `SELECT results FROM geocode_cache WHERE cache_key = $1 AND expires_at > now()`,
    [chave],
  )
  const bruto = rows[0]?.results
  if (!Array.isArray(bruto)) return null
  // O cache é gravado pelo próprio proxy já no formato do contrato; validação
  // leve de shape para não devolver lixo se o banco foi mexido à mão.
  const resultados: GeocodeResult[] = []
  for (const item of bruto) {
    const candidato = item as Partial<GeocodeResult>
    if (
      typeof candidato.label === 'string' &&
      typeof candidato.lat === 'number' &&
      typeof candidato.lng === 'number'
    ) {
      resultados.push({ label: candidato.label, lat: candidato.lat, lng: candidato.lng })
    }
  }
  return resultados
}

async function gravarCache(chave: string, resultados: GeocodeResult[]): Promise<void> {
  await query(
    `INSERT INTO geocode_cache (cache_key, results, expires_at)
     VALUES ($1, $2::jsonb, now() + ${CACHE_TTL_SQL})
     ON CONFLICT (cache_key) DO UPDATE
        SET results = EXCLUDED.results,
            created_at = now(),
            expires_at = EXCLUDED.expires_at`,
    [chave, JSON.stringify(resultados)],
  )
  // Higiene barata (índice em expires_at): expirados não podem se acumular.
  await query(`DELETE FROM geocode_cache WHERE expires_at < now()`)
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

/** `GET /geocode/reverse?lat=&lng=` — resolve o endereço a partir das coordenadas. */
export async function reverseGeocodeHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return json({ message: 'Token de acesso não informado.', code: 'missing_access_token' }, 401)
  }

  if (!getPool()) return databaseUnavailable()

  const lat = Number(context.url.searchParams.get('lat'))
  const lng = Number(context.url.searchParams.get('lng'))
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return validationErrorResponse('Informe coordenadas válidas (`lat` entre -90 e 90, `lng` entre -180 e 180).')
  }

  if (!dentroDoLimite(memberId)) {
    logger.warn('geocode.rate_limited', { memberId, path: '/geocode/reverse' })
    return json(
      { message: 'Muitas buscas de endereço. Tente novamente em instantes.', code: 'rate_limited' },
      429,
    )
  }

  // Cache compartilhado: chave arredondada a ~1 m (5 casas decimais).
  const chave = `reverse|${lat.toFixed(5)}|${lng.toFixed(5)}`
  const emCache = await lerCacheReverso(chave)
  if (emCache) {
    return json(emCache)
  }

  try {
    const label = await consultarProvedorReverso(lat, lng, env.env.GEOCODE_PROVIDER_URL ?? DEFAULT_PROVIDER_URL)
    await gravarCacheReverso(chave, label)
    return json({ label })
  } catch (error) {
    logger.warn('geocode.reverse_failed', {
      memberId,
      error: error instanceof Error ? error.message : String(error),
    })
    return json(
      { message: 'Serviço de geocodificação indisponível no momento.', code: 'geocoding_unavailable' },
      503,
    )
  }
}

/** `GET /geocode/search?q=&limit=` — busca de endereços pelo proxy autenticado. */
export async function searchGeocodeHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const memberId = await currentMemberId(context)
  if (!memberId) {
    return json({ message: 'Token de acesso não informado.', code: 'missing_access_token' }, 401)
  }

  if (!getPool()) return databaseUnavailable()

  const consulta = (context.url.searchParams.get('q') ?? '').trim()
  if (consulta.length < 3) {
    return validationErrorResponse('Informe uma consulta com pelo menos 3 caracteres (`q`).')
  }

  const limiteParametro = context.url.searchParams.get('limit')
  let limite = 5
  if (limiteParametro !== null) {
    limite = Number(limiteParametro)
    if (!Number.isInteger(limite) || limite < 1 || limite > 10) {
      return validationErrorResponse('O `limit` deve ser um inteiro entre 1 e 10.')
    }
  }

  if (!dentroDoLimite(memberId)) {
    logger.warn('geocode.rate_limited', { memberId, query: consulta })
    return json(
      { message: 'Muitas buscas de endereço. Tente novamente em instantes.', code: 'rate_limited' },
      429,
    )
  }

  const chave = chaveDeCache(consulta, limite)
  const emCache = await lerCache(chave)
  if (emCache) {
    return json(emCache)
  }

  try {
    const resultados = await consultarProvedor(
      consulta,
      limite,
      env.env.GEOCODE_PROVIDER_URL ?? DEFAULT_PROVIDER_URL,
    )
    await gravarCache(chave, resultados)
    return json(resultados)
  } catch (error) {
    logger.warn('geocode.provider_failed', {
      memberId,
      query: consulta,
      error: error instanceof Error ? error.message : String(error),
    })
    return json(
      { message: 'Serviço de geocodificação indisponível no momento.', code: 'geocoding_unavailable' },
      503,
    )
  }
}
