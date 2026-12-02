// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { getEnv, parseEnv } from './env.js'

describe('parseEnv', () => {
  it('aplica os padrões quando nada é informado', () => {
    const result = parseEnv({})
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.env.NODE_ENV).toBe('development')
      expect(result.env.LOG_LEVEL).toBe('info')
      expect(result.env.DATABASE_URL).toBeUndefined()
    }
  })

  it('rejeita valores inválidos', () => {
    const result = parseEnv({ NODE_ENV: 'producao' })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.issues.join(' ')).toContain('NODE_ENV')
  })

  it('exige DATABASE_URL e SESSION_SECRET em produção', () => {
    const result = parseEnv({ NODE_ENV: 'production' })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.issues).toEqual([
        'DATABASE_URL: obrigatória em produção',
        'SESSION_SECRET: obrigatória em produção',
      ])
    }
  })

  it('aceita produção com as variáveis obrigatórias', () => {
    const result = parseEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@host/db',
      SESSION_SECRET: 'a'.repeat(32),
    })
    expect(result.ok).toBe(true)
  })

  it('exige SESSION_SECRET com no mínimo 32 caracteres', () => {
    const result = parseEnv({ SESSION_SECRET: 'curto' })
    expect(result.ok).toBe(false)
  })

  it('não exige banco fora de produção', () => {
    expect(parseEnv({ NODE_ENV: 'development' }).ok).toBe(true)
  })
})

describe('getEnv', () => {
  it('devolve o ambiente validado', () => {
    expect(getEnv({ LOG_LEVEL: 'debug' }).LOG_LEVEL).toBe('debug')
  })

  it('lança um erro com a lista de problemas', () => {
    expect(() => getEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/)
  })
})
