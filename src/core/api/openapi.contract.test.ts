import { describe, expect, it } from 'vitest'
import openApiRaw from '../../../openapi/openapi.json?raw'

interface Operation {
  summary?: string
  security?: unknown[]
  parameters?: Array<{ name: string; in: string; required?: boolean }>
  responses: Record<string, unknown>
}

interface OpenApiDocument {
  openapi: string
  info: { title: string; version: string }
  servers: Array<{ url: string }>
  paths: Record<string, Record<string, Operation>>
  components: {
    securitySchemes: Record<string, unknown>
    schemas: Record<string, unknown>
  }
}

const openApi = JSON.parse(openApiRaw) as OpenApiDocument

// Varre o código do front para encontrar todo endpoint consumido via apiClient.
const sourceFiles = import.meta.glob('/src/**/*.{ts,tsx}', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>

const API_CALL_PATTERN = /apiClient\.(get|post|put|patch|delete)\(\s*([`'"])([^`'"]*)\2/g

interface ApiCall {
  method: string
  path: string
  file: string
}

function normalizePath(rawPath: string): string {
  return rawPath.replace(/\$\{[^}]+\}/g, (match) => `{${match.slice(2, -1)}}`)
}

function collectApiCalls(): ApiCall[] {
  const calls: ApiCall[] = []
  for (const [file, content] of Object.entries(sourceFiles)) {
    if (file.includes('.test.')) continue
    for (const match of content.matchAll(API_CALL_PATTERN)) {
      calls.push({ method: match[1], path: normalizePath(match[3]), file })
    }
  }
  return calls
}

function pathParameters(path: string): string[] {
  return [...path.matchAll(/\{([^}]+)\}/g)].map((match) => match[1])
}

describe('contrato OpenAPI (P0-01)', () => {
  it('é versionado e descreve a API da aplicação', () => {
    expect(openApi.openapi).toMatch(/^3\.1/)
    expect(openApi.info.title).toBe('Militância Conectada API')
    expect(openApi.info.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(openApi.servers.map((server) => server.url)).toContain('/api')
  })

  it('documenta todos os endpoints usados pelo front', () => {
    const calls = collectApiCalls()
    expect(calls.length).toBeGreaterThan(10)

    for (const call of calls) {
      const operations = openApi.paths[call.path]
      expect(operations, `${call.method.toUpperCase()} ${call.path} (${call.file})`).toBeDefined()
      expect(
        operations?.[call.method],
        `${call.method.toUpperCase()} ${call.path} (${call.file})`,
      ).toBeDefined()
    }
  })

  it('declara os parâmetros de caminho usados nas URLs', () => {
    for (const call of collectApiCalls()) {
      const operation = openApi.paths[call.path]?.[call.method]
      if (!operation) continue
      const declared = (operation.parameters ?? []).map((parameter) => parameter.name)
      for (const parameter of pathParameters(call.path)) {
        expect(declared, `${call.path} (${parameter})`).toContain(parameter)
      }
    }
  })

  it('documenta paginação e MemberSummary no diretório', () => {
    const directory = openApi.paths['/members']?.get
    const parameterNames = (directory?.parameters ?? []).map((parameter) => parameter.name)

    expect(directory).toBeDefined()
    expect(parameterNames).toEqual(
      expect.arrayContaining(['page', 'pageSize', 'q', 'city', 'role']),
    )
    expect(openApi.components.schemas.MemberSummary).toBeDefined()
    expect(openApi.components.schemas.PaginationMeta).toBeDefined()
    expect(openApi.components.schemas.DirectoryMembersResponse).toBeDefined()
  })

  it('marca explicitamente os endpoints públicos', () => {
    const anonymousOperations: Array<[string, string, Operation]> = []
    for (const [path, operations] of Object.entries(openApi.paths)) {
      for (const [method, operation] of Object.entries(operations)) {
        if (path.startsWith('/public/') || path === '/auth/login') {
          anonymousOperations.push([method, path, operation])
        }
      }
    }

    expect(anonymousOperations.length).toBeGreaterThanOrEqual(3)
    for (const [method, path, operation] of anonymousOperations) {
      expect(operation.security, `${method.toUpperCase()} ${path}`).toEqual([])
    }
  })

  it('usa o cookie de refresh (não o bearer) na renovação de token', () => {
    const refresh = openApi.paths['/auth/refresh']?.post
    expect(refresh).toBeDefined()
    expect(refresh?.security).toEqual([{ refreshCookie: [] }])
  })

  it('exige autenticação eForbidden no painel admin', () => {
    const admin = openApi.paths['/admin/summary']?.get
    expect(admin).toBeDefined()
    expect(Object.keys(admin?.responses ?? {})).toContain('403')
    expect(Object.keys(admin?.responses ?? {})).toContain('401')
  })

  it('resolve todas as referências de schema', () => {
    const references = new Set<string>()
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) {
        node.forEach(walk)
        return
      }
      if (node && typeof node === 'object') {
        for (const [key, value] of Object.entries(node)) {
          if (key === '$ref' && typeof value === 'string') references.add(value)
          else walk(value)
        }
      }
    }
    walk(openApi)

    expect(references.size).toBeGreaterThan(10)
    for (const reference of references) {
      if (!reference.startsWith('#/components/schemas/')) continue
      const name = reference.replace('#/components/schemas/', '')
      expect(openApi.components.schemas[name], reference).toBeDefined()
    }
  })

  it('declara os esquemas de segurança usados pelo front', () => {
    expect(Object.keys(openApi.components.securitySchemes)).toEqual(
      expect.arrayContaining(['bearerAuth', 'refreshCookie']),
    )
  })
})
