import { describe, expect, it } from 'vitest'
import { en } from './en'
import { ptBR } from './pt-BR'

function collectKeys(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix]
  return Object.entries(value).flatMap(([key, child]) =>
    collectKeys(child, prefix ? `${prefix}.${key}` : key),
  )
}

function lookup(resources: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((current, segment) => {
    if (typeof current !== 'object' || current === null) return undefined
    return (current as Record<string, unknown>)[segment]
  }, resources)
}

/** Chaves usadas de forma estática no código (`t('chave')` / `i18n.t("chave")`). */
const sourceFiles = import.meta.glob('/src/**/*.{ts,tsx}', {
  eager: true,
  query: '?raw',
  import: 'default',
}) as Record<string, string>

const STATIC_KEY_PATTERN = /\bt\(\s*['"]([^'"]+)['"]/g

function collectUsedKeys(): string[] {
  const used = new Set<string>()
  for (const [file, content] of Object.entries(sourceFiles)) {
    if (file.includes('.test.') || file.includes('/i18n/resources/')) continue
    for (const match of content.matchAll(STATIC_KEY_PATTERN)) {
      used.add(match[1])
    }
  }
  return [...used].sort()
}

describe('traduções', () => {
  it('mantém as mesmas chaves em português e inglês', () => {
    const ptKeys = collectKeys(ptBR).sort()
    const enKeys = collectKeys(en).sort()

    expect(enKeys).toEqual(ptKeys)
  })

  it('não deixa valores vazios', () => {
    const empty: string[] = []

    const walk = (value: unknown, path: string) => {
      if (typeof value === 'string') {
        if (value.trim().length === 0) empty.push(path)
        return
      }
      if (typeof value === 'object' && value !== null) {
        for (const [key, child] of Object.entries(value)) {
          walk(child, path ? `${path}.${key}` : key)
        }
      }
    }

    walk(ptBR, '')
    walk(en, '')

    expect(empty).toEqual([])
  })

  it('tem tradução para toda chave usada no código', () => {
    const missing = collectUsedKeys().filter(
      (key) => lookup(ptBR as unknown as Record<string, unknown>, key) === undefined,
    )

    expect(missing).toEqual([])
  })
})
