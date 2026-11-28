import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * Fila de mutações executadas offline (P1-09).
 *
 * Quando o app está sem rede, ações que alteram dados (curtir, comentar,
 * publicar, confirmar presença) são enfileiradas localmente e reenviadas
 * assim que a conexão voltar. A fila é persistida, então sobrevive a recargas.
 */

export type QueuedMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export interface QueuedMutation {
  id: string
  method: QueuedMethod
  /** Caminho da API (ex.: `/posts/p1/likes`). */
  url: string
  body?: unknown
  /** Descrição curta para a UI ("Curtir publicação"). */
  label: string
  createdAt: string
  attempts: number
}

interface OfflineQueueState {
  items: QueuedMutation[]
  isFlushing: boolean
  enqueue: (mutation: Omit<QueuedMutation, 'id' | 'createdAt' | 'attempts'>) => void
  remove: (id: string) => void
  clear: () => void
  setFlushing: (value: boolean) => void
  markAttempt: (id: string) => void
}

export const useOfflineQueueStore = create<OfflineQueueState>()(
  persist(
    (set) => ({
      items: [],
      isFlushing: false,
      enqueue: (mutation) =>
        set((state) => ({
          items: [
            ...state.items,
            {
              ...mutation,
              id: `queued-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              createdAt: new Date().toISOString(),
              attempts: 0,
            },
          ],
        })),
      remove: (id) => set((state) => ({ items: state.items.filter((item) => item.id !== id) })),
      clear: () => set({ items: [] }),
      setFlushing: (value) => set({ isFlushing: value }),
      markAttempt: (id) =>
        set((state) => ({
          items: state.items.map((item) =>
            item.id === id ? { ...item, attempts: item.attempts + 1 } : item,
          ),
        })),
    }),
    {
      name: 'militancia.offlineQueue',
      partialize: (state) => ({ items: state.items }),
    },
  ),
)

/** Lista as mutações pendentes (usada pela fila e pelos testes). */
export function getQueuedMutations(): QueuedMutation[] {
  return useOfflineQueueStore.getState().items
}
