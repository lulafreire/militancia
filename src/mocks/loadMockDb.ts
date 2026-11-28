import type * as MockDbModule from '@/mocks/db'

export type MockDb = typeof MockDbModule.mockDb

/**
 * Carrega o banco em memória sob demanda.
 *
 * O import dinâmico evita que os mocks (e os dados de exemplo) entrem no bundle
 * inicial da aplicação: em produção (`VITE_USE_MOCKS=false`) esse chunk nunca é
 * baixado.
 */
export async function loadMockDb(): Promise<MockDb> {
  const module = await import('@/mocks/db')
  return module.mockDb
}
