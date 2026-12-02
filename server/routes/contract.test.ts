// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { API_VERSION } from './health.js'
import { routes } from './index.js'

interface OpenApiOperation {
  operationId?: string
}

interface OpenApiDocument {
  info: { version: string }
  paths: Record<string, Record<string, OpenApiOperation>>
}

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const

const spec = JSON.parse(
  readFileSync(fileURLToPath(new URL('../../openapi/openapi.json', import.meta.url)), 'utf8'),
) as OpenApiDocument

/** Converte `/members/{memberId}` (OpenAPI) em `/members/:memberId` (roteador interno). */
function toRoutePath(specPath: string): string {
  return specPath.replace(/\{([^}]+)\}/g, ':$1')
}

/** Índice `MÉTODO /caminho` -> `operationId` de todas as operações do contrato. */
function contractOperations(): Map<string, string> {
  const operations = new Map<string, string>()
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(item)) {
      if (!HTTP_METHODS.includes(method as (typeof HTTP_METHODS)[number])) continue
      operations.set(`${method.toUpperCase()} ${toRoutePath(path)}`, operation.operationId ?? '')
    }
  }
  return operations
}

const contract = contractOperations()
const operationalRoutes = routes.filter((route) => route.operationId === 'health')
const contractRoutes = routes.filter((route) => route.operationId !== 'health')

describe('contrato OpenAPI × tabela de rotas', () => {
  it('a versão da API é igual à versão do contrato', () => {
    expect(API_VERSION).toBe(spec.info.version)
  })

  it('o contrato declara 50 operações, todas com operationId', () => {
    expect(contract.size).toBe(50)
    expect([...contract.values()].every((id) => id.length > 0)).toBe(true)
  })

  it('toda operação do contrato tem uma rota correspondente', () => {
    const routeKeys = new Set(contractRoutes.map((route) => `${route.method} ${route.path}`))
    const missing = [...contract.keys()].filter((key) => !routeKeys.has(key))
    expect(missing).toEqual([])
  })

  it('toda rota existe no contrato (sem rotas extras)', () => {
    const missing = contractRoutes
      .map((route) => `${route.method} ${route.path}`)
      .filter((key) => !contract.has(key))
    expect(missing).toEqual([])
  })

  it('o operationId da rota é o mesmo do contrato', () => {
    for (const route of contractRoutes) {
      const key = `${route.method} ${route.path}`
      expect(contract.get(key), key).toBe(route.operationId)
    }
  })

  it('os operationIds das rotas são únicos', () => {
    const ids = routes.map((route) => route.operationId)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('a rota /health é operacional e não faz parte do contrato', () => {
    expect(operationalRoutes).toHaveLength(1)
    expect(operationalRoutes[0]?.path).toBe('/health')
    expect(contract.has('GET /health')).toBe(false)
  })
})
