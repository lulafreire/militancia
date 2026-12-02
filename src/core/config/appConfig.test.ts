import { describe, expect, it } from 'vitest'
import { parseEnv, resolveUseMocks } from '@/core/config/appConfig'

describe('resolveUseMocks', () => {
  it('usa mocks em dev com VITE_USE_MOCKS=true', () => {
    expect(resolveUseMocks({ MODE: 'development', VITE_USE_MOCKS: 'true' })).toBe(true)
  })

  it('usa mocks em testes mesmo sem variáveis', () => {
    expect(resolveUseMocks({ MODE: 'test' })).toBe(true)
  })

  it('usa mocks em build de demonstração sem variáveis', () => {
    expect(resolveUseMocks({ MODE: 'production' })).toBe(true)
  })

  it('desliga mocks quando há API configurada', () => {
    expect(
      resolveUseMocks({ MODE: 'production', VITE_API_BASE_URL: 'https://api.exemplo.org' }),
    ).toBe(false)
  })

  it('respeita VITE_USE_MOCKS=false explícito', () => {
    expect(
      resolveUseMocks({
        MODE: 'production',
        VITE_USE_MOCKS: 'false',
        VITE_API_BASE_URL: 'https://api.exemplo.org',
      }),
    ).toBe(false)
  })

  it('permite forçar mocks com VITE_USE_MOCKS=true mesmo com API configurada', () => {
    expect(
      resolveUseMocks({
        MODE: 'production',
        VITE_USE_MOCKS: 'true',
        VITE_API_BASE_URL: 'https://api.exemplo.org',
      }),
    ).toBe(true)
  })

  it('força mocks em testes mesmo com VITE_USE_MOCKS=false', () => {
    expect(
      resolveUseMocks({
        MODE: 'test',
        VITE_USE_MOCKS: 'false',
        VITE_API_BASE_URL: 'https://api.exemplo.org',
      }),
    ).toBe(true)
  })
})

describe('parseEnv', () => {
  it('aceita uma configuração válida', () => {
    const env = parseEnv({
      MODE: 'development',
      VITE_USE_MOCKS: 'false',
      VITE_API_BASE_URL: 'http://localhost:8080/api',
      VITE_PARTY_NAME: 'Partido Teste',
      VITE_TILE_PROVIDER: 'osm',
    })
    expect(env.VITE_USE_MOCKS).toBe('false')
    expect(env.VITE_API_BASE_URL).toBe('http://localhost:8080/api')
  })

  it('aceita a API no mesmo domínio (caminho relativo, ADR 0004)', () => {
    const env = parseEnv({ VITE_API_BASE_URL: '/api' })
    expect(env.VITE_API_BASE_URL).toBe('/api')
  })

  it('trata variáveis vazias como ausentes', () => {
    const env = parseEnv({
      VITE_USE_MOCKS: '',
      VITE_API_BASE_URL: '  ',
      VITE_PARTY_NAME: '',
      VITE_TILE_PROVIDER: '',
    })
    expect(env.VITE_USE_MOCKS).toBeUndefined()
    expect(env.VITE_API_BASE_URL).toBeUndefined()
    expect(env.VITE_PARTY_NAME).toBeUndefined()
    expect(env.VITE_TILE_PROVIDER).toBeUndefined()
  })

  it('rejeita VITE_USE_MOCKS inválido com mensagem clara', () => {
    expect(() => parseEnv({ VITE_USE_MOCKS: 'yes' })).toThrow(/VITE_USE_MOCKS/)
  })

  it('rejeita URL de API malformada', () => {
    expect(() => parseEnv({ VITE_API_BASE_URL: 'nao-e-url' })).toThrow(/VITE_API_BASE_URL/)
  })

  it('rejeita provedor de tiles desconhecido', () => {
    expect(() => parseEnv({ VITE_TILE_PROVIDER: 'google' })).toThrow(/VITE_TILE_PROVIDER/)
  })

  it('exige chave do MapTiler quando o provedor é maptiler', () => {
    expect(() => parseEnv({ VITE_TILE_PROVIDER: 'maptiler' })).toThrow(/VITE_MAPTILER_KEY/)
    expect(
      parseEnv({ VITE_TILE_PROVIDER: 'maptiler', VITE_MAPTILER_KEY: 'chave-publica' })
        .VITE_MAPTILER_KEY,
    ).toBe('chave-publica')
  })
})
