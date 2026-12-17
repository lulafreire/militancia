import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useOfflineQueue } from './useOfflineQueue'

const flushOfflineQueue = vi.hoisted(() => vi.fn())

vi.mock('@/core/services/offlineQueue.service', () => ({ flushOfflineQueue }))

// O hook usa `useQueryClient` (C7 — invalida o feed/eventos após sincronizar).
function createWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client }, children)
  }
}

type MessageListener = (event: MessageEvent) => void

const serviceWorkerMock = vi.hoisted(() => ({
  listeners: [] as MessageListener[],
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}))

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
}

function installServiceWorkerMock() {
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      addEventListener: serviceWorkerMock.addEventListener,
      removeEventListener: serviceWorkerMock.removeEventListener,
    },
  })

  serviceWorkerMock.addEventListener.mockImplementation((_type: string, listener: MessageListener) => {
    serviceWorkerMock.listeners.push(listener)
  })
  serviceWorkerMock.removeEventListener.mockImplementation((_type: string, listener: MessageListener) => {
    serviceWorkerMock.listeners = serviceWorkerMock.listeners.filter((item) => item !== listener)
  })
}

describe('useOfflineQueue', () => {
  beforeEach(() => {
    flushOfflineQueue.mockReset()
    flushOfflineQueue.mockResolvedValue({ sent: 0, failed: 0, remaining: 0 })
    serviceWorkerMock.listeners = []
    serviceWorkerMock.addEventListener.mockReset()
    serviceWorkerMock.removeEventListener.mockReset()
    setOnline(true)
    installServiceWorkerMock()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('expõe a quantidade de ações pendentes da fila', () => {
    const { result } = renderHook(() => useOfflineQueue(), { wrapper: createWrapper() })

    expect(result.current.pending).toBe(0)
    expect(result.current.isFlushing).toBe(false)
  })

  it('não sincroniza a fila quando o navegador está offline', async () => {
    setOnline(false)
    const { result } = renderHook(() => useOfflineQueue(), { wrapper: createWrapper() })

    await act(async () => {
      await result.current.flush()
    })

    expect(flushOfflineQueue).not.toHaveBeenCalled()
  })

  it('sincroniza a fila quando a conexão volta', async () => {
    renderHook(() => useOfflineQueue(), { wrapper: createWrapper() })

    act(() => {
      window.dispatchEvent(new Event('online'))
    })

    await waitFor(() => {
      expect(flushOfflineQueue).toHaveBeenCalledTimes(1)
    })
  })

  it('sincroniza a fila quando o service worker pede', async () => {
    renderHook(() => useOfflineQueue(), { wrapper: createWrapper() })

    const listener = serviceWorkerMock.listeners[0]
    expect(listener).toBeDefined()

    act(() => {
      listener({ data: { type: 'flush-offline-queue' } } as MessageEvent)
    })

    await waitFor(() => {
      expect(flushOfflineQueue).toHaveBeenCalledTimes(1)
    })
  })

  it('ignora mensagens do service worker de outro tipo', async () => {
    renderHook(() => useOfflineQueue(), { wrapper: createWrapper() })

    const listener = serviceWorkerMock.listeners[0]

    act(() => {
      listener({ data: { type: 'outra-mensagem' } } as MessageEvent)
    })

    await Promise.resolve()

    expect(flushOfflineQueue).not.toHaveBeenCalled()
  })

  it('remove os ouvintes ao desmontar', () => {
    const { unmount } = renderHook(() => useOfflineQueue(), { wrapper: createWrapper() })

    unmount()

    expect(serviceWorkerMock.removeEventListener).toHaveBeenCalledTimes(1)
    expect(serviceWorkerMock.listeners).toHaveLength(0)
  })
})
