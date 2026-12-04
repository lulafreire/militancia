import '@testing-library/jest-dom/vitest'

/**
 * Garante um `Storage` funcional em `globalThis` (e em `window`).
 *
 * O Node 26 expõe `localStorage`/`sessionStorage` como globais (Web Storage nativa).
 * Sem `--localstorage-file`, esses globais devolvem `undefined` — e, como já
 * existem no ambiente, o `Storage` do jsdom é sombreado por eles. O `persist` do
 * zustand perde o storage e quebra com `Cannot read properties of undefined
 * (reading 'setItem')`, derrubando todos os testes que tocam os stores (209
 * falhas na primeira execução no Node 26).
 *
 * Em vez de depender do storage do ambiente, o setup instala uma implementação
 * em memória da API Web Storage. Isso deixa o ambiente de teste **igual em
 * qualquer versão do Node** (o CI roda em Node 26, o ambiente local pode estar
 * em outra) e não dispara os avisos de Web Storage do Node.
 */

type StorageName = 'localStorage' | 'sessionStorage'

/** Implementação em memória da API Web Storage (o que o jsdom e os navegadores oferecem). */
function createMemoryStorage(): Storage {
  const data = new Map<string, string>()

  const storage = {
    get length(): number {
      return data.size
    },
    clear(): void {
      data.clear()
    },
    getItem(key: string): string | null {
      return data.has(key) ? (data.get(key) as string) : null
    },
    key(index: number): string | null {
      const keys = [...data.keys()]
      return index >= 0 && index < keys.length ? keys[index] : null
    },
    removeItem(key: string): void {
      data.delete(key)
    },
    setItem(key: string, value: string): void {
      data.set(key, String(value))
    },
  }

  // O `Storage` da DOM lib declara um índice de assinatura; a implementação
  // acima cobre a API inteira, então o cast só preenche o tipo.
  return storage as Storage
}

function defineStorage(target: object, name: StorageName, storage: Storage): void {
  const descriptor = { value: storage, configurable: true, writable: true, enumerable: true }
  try {
    Object.defineProperty(target, name, descriptor)
  } catch {
    // O global nativo do Node pode não ser configurável; tenta atribuir.
    try {
      ;(target as Record<string, unknown>)[name] = storage
    } catch {
      // Sem alternativa: o ambiente já oferece um storage utilizável.
    }
  }
}

function installStorage(name: StorageName): void {
  const storage = createMemoryStorage()
  defineStorage(globalThis, name, storage)
  if (typeof window !== 'undefined' && window !== (globalThis as unknown as Window)) {
    defineStorage(window, name, storage)
  }
}

installStorage('localStorage')
installStorage('sessionStorage')
