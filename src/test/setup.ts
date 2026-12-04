import '@testing-library/jest-dom/vitest'

/**
 * Instala o `Storage` do jsdom em `globalThis`.
 *
 * O Node 26 expõe `localStorage`/`sessionStorage` como globais (Web Storage
 * nativa). No ambiente `jsdom` do Vitest, esse global nativo fica no lugar do
 * `Storage` do jsdom e o `localStorage` acaba `undefined` — o `persist` do
 * zustand perde o storage e `setItem`/`clear` quebram, derrubando de uma vez
 * todos os testes que tocam os stores (209 falhas na primeira execução no
 * Node 26).
 *
 * Instalar o storage do jsdom explicitamente deixa o ambiente de teste
 * independente da versão do Node. Só faz sentido no ambiente `jsdom`: os testes
 * do servidor rodam com `// @vitest-environment node`, onde `window` não
 * existe.
 */
function installDomStorage(name: 'localStorage' | 'sessionStorage'): void {
  if (typeof window === 'undefined') return
  const storage = window[name]
  if (!storage) return
  Object.defineProperty(globalThis, name, {
    value: storage,
    configurable: true,
    writable: true,
    enumerable: true,
  })
}

installDomStorage('localStorage')
installDomStorage('sessionStorage')
