import { describe, expect, it } from 'vitest'
import { formatDate, formatNumber, initials, percent } from '@/core/utils/format'

describe('format utils', () => {
  it('gera iniciais com uma ou duas letras', () => {
    expect(initials('Ana Souza')).toBe('AS')
    expect(initials('Ana')).toBe('A')
    expect(initials('  Ana  Maria  Silva ')).toBe('AM')
    expect(initials('')).toBe('')
  })

  it('formata datas em pt-BR', () => {
    expect(formatDate('2026-11-20T12:00:00.000Z')).toContain('2026')
    expect(formatDate('invalida')).toBe('—')
  })

  it('formata números com separador brasileiro', () => {
    expect(formatNumber(1200)).toBe('1.200')
  })

  it('calcula percentuais com segurança', () => {
    expect(percent(50, 100)).toBe(50)
    expect(percent(5, 0)).toBe(0)
  })
})
