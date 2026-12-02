import type { HttpMethod, Route, RouteParams } from './types.js'

/**
 * Roteador interno da API.
 *
 * Substitui o roteamento por arquivos da Vercel: o plano Hobby limita a 12 funções por
 * deploy e o contrato tem 41 caminhos, então todas as operações são servidas por uma única
 * função (`api/index.ts`) que recebe as requisições e as despacha por método e caminho.
 *
 * Ver `docs/adr/0004-api-no-mesmo-dominio.md`.
 */

export type MatchResult =
  | { kind: 'match'; route: Route; params: RouteParams }
  | { kind: 'method-not-allowed'; allowed: HttpMethod[] }
  | { kind: 'not-found' }

/** Divide um caminho em segmentos, ignorando barras extras nas pontas. */
export function splitPath(pathname: string): string[] {
  return pathname.split('/').filter((segment) => segment.length > 0)
}

/**
 * Casa um caminho concreto com o padrão de uma rota.
 *
 * Padrões aceitam segmentos nomeados (`:memberId`) e um curinga final (`*`).
 */
export function matchPath(pattern: string, pathname: string): RouteParams | null {
  const patternSegments = splitPath(pattern)
  const pathSegments = splitPath(pathname)

  if (patternSegments[patternSegments.length - 1] === '*') {
    if (pathSegments.length < patternSegments.length - 1) return null
  } else if (patternSegments.length !== pathSegments.length) {
    return null
  }

  const params: RouteParams = {}
  for (let index = 0; index < patternSegments.length; index += 1) {
    const patternSegment = patternSegments[index]
    const pathSegment = pathSegments[index]

    if (patternSegment === '*') {
      params['*'] = pathSegments.slice(index).join('/')
      return params
    }
    if (pathSegment === undefined) return null

    if (patternSegment.startsWith(':')) {
      const name = patternSegment.slice(1)
      if (pathSegment.length === 0) return null
      params[name] = decodeURIComponent(pathSegment)
      continue
    }
    if (patternSegment !== pathSegment) return null
  }
  return params
}

/**
 * Procura a rota que atende a requisição.
 *
 * Quando o caminho existe mas o método não, devolve os métodos aceitos (para o 405 com
 * cabeçalho `Allow`).
 */
export function matchRoute(
  routes: readonly Route[],
  method: string,
  pathname: string,
): MatchResult {
  const normalizedMethod = method.toUpperCase()
  const allowed = new Set<HttpMethod>()
  let pathExists = false

  for (const route of routes) {
    const params = matchPath(route.path, pathname)
    if (params === null) continue
    pathExists = true
    if (route.method === normalizedMethod) {
      return { kind: 'match', route, params }
    }
    allowed.add(route.method)
  }

  if (pathExists) {
    return { kind: 'method-not-allowed', allowed: [...allowed] }
  }
  return { kind: 'not-found' }
}
