import { describe, expect, it } from 'vitest'
import { resolveUseMocks } from '@/core/config/appConfig'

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
})
