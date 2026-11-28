import { describe, expect, it, vi } from 'vitest'
import {
  formatDate,
  formatDateTime,
  formatNumber,
  formatRelativeTime,
  initials,
  percent,
} from '@/core/utils/format'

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
    expect(formatDateTime('2026-11-20T12:00:00.000Z')).toContain('2026')
    expect(formatDateTime('invalida')).toBe('—')
  })

  it('formata tempo relativo em minutos, horas e dias', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-20T12:00:00.000Z'))

    expect(formatRelativeTime('2026-11-20T11:30:00.000Z')).toContain('30')
    expect(formatRelativeTime('2026-11-20T09:00:00.000Z')).toContain('3')
    expect(formatRelativeTime('2026-11-18T12:00:00.000Z')).toContain('anteontem')
    expect(formatRelativeTime('invalida')).toBe('—')

    vi.useRealTimers()
  })

  it('formata números com separador brasileiro', () => {
    expect(formatNumber(1200)).toBe('1.200')
  })

  it('calcula percentuais com segurança', () => {
    expect(percent(50, 100)).toBe(50)
    expect(percent(5, 0)).toBe(0)
    expect(percent(5, -1)).toBe(0)
  })
})
