import { describe, expect, it } from 'vitest'
import firebaseConfigRaw from '../../../firebase.json?raw'
import vercelConfigRaw from '../../../vercel.json?raw'
import { CONTENT_SECURITY_POLICY, SECURITY_HEADERS } from '@/core/config/securityHeaders'

interface HeaderEntry {
  key: string
  value: string
}

interface HeaderRule {
  source: string
  headers: HeaderEntry[]
}

function parseJson(raw: string): unknown {
  return JSON.parse(raw)
}

function findRule(rules: HeaderRule[], source: string): Record<string, string> {
  const rule = rules.find((item) => item.source === source)
  expect(rule, `regra de cabeçalho "${source}" não encontrada`).toBeDefined()
  return Object.fromEntries(rule!.headers.map((entry) => [entry.key, entry.value]))
}

const cspDirectives = Object.fromEntries(
  CONTENT_SECURITY_POLICY.split(';').map((part) => {
    const [name, ...values] = part.trim().split(/\s+/)
    return [name, values.join(' ')]
  }),
)

describe('cabeçalhos de segurança (P0-08)', () => {
  it('vercel.json aplica os cabeçalhos em todas as rotas', () => {
    const config = parseJson(vercelConfigRaw) as { headers: HeaderRule[] }
    expect(findRule(config.headers, '/(.*)')).toEqual(SECURITY_HEADERS)
  })

  it('firebase.json aplica os cabeçalhos em todas as rotas', () => {
    const config = parseJson(firebaseConfigRaw) as { hosting: { headers: HeaderRule[] } }
    expect(findRule(config.hosting.headers, '**')).toEqual(SECURITY_HEADERS)
  })

  it('CSP restringe frames, objetos e base', () => {
    expect(cspDirectives['default-src']).toBe("'self'")
    expect(cspDirectives['frame-ancestors']).toBe("'none'")
    expect(cspDirectives['object-src']).toBe("'none'")
    expect(cspDirectives['base-uri']).toBe("'self'")
    expect(cspDirectives['form-action']).toBe("'self'")
  })

  it('script-src não permite inline nem eval', () => {
    expect(cspDirectives['script-src']).toBe("'self'")
    expect(cspDirectives['script-src']).not.toContain('unsafe-inline')
    expect(cspDirectives['script-src']).not.toContain('unsafe-eval')
  })

  it('connect-src cobre mapa, usa a API same-origin e permite ampliar a origem', () => {
    expect(cspDirectives['connect-src']).toContain('https://tile.openstreetmap.org')
    expect(cspDirectives['connect-src']).toContain('https://api.maptiler.com')
    expect(cspDirectives['connect-src']).toContain("'self'")
    expect(cspDirectives['connect-src']).not.toContain('https://nominatim.openstreetmap.org')
    // Worker do MapLibre é criado a partir de blob.
    expect(cspDirectives['worker-src']).toContain('blob:')
  })

  it('Permissions-Policy permite geolocalização e bloqueia câmera/microfone', () => {
    const policy = SECURITY_HEADERS['Permissions-Policy']
    expect(policy).toContain('geolocation=(self)')
    expect(policy).toContain('camera=()')
    expect(policy).toContain('microphone=()')
  })
})
