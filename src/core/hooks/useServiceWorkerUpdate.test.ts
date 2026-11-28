import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useServiceWorkerUpdate } from './useServiceWorkerUpdate'

interface RegisterOptions {
  onRegisteredSW?: (swUrl: string, registration?: ServiceWorkerRegistration | null) => void
  onRegisterError?: (error: unknown) => void
}

const addBreadcrumb = vi.hoisted(() => vi.fn())

vi.mock('@/core/services/errorReporter', () => ({ addBreadcrumb }))

const swMock = vi.hoisted(() => ({
  state: { needRefresh: false, offlineReady: false },
  updateServiceWorker: vi.fn(),
  options: undefined as RegisterOptions | undefined,
}))

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: (options: RegisterOptions) => {
    swMock.options = options
    return {
      needRefresh: swMock.state.needRefresh,
      offlineReady: swMock.state.offlineReady,
      updateServiceWorker: swMock.updateServiceWorker,
    }
  },
}))

describe('useServiceWorkerUpdate', () => {
  beforeEach(() => {
    addBreadcrumb.mockReset()
    swMock.updateServiceWorker.mockReset()
    swMock.state.needRefresh = false
    swMock.state.offlineReady = false
    swMock.options = undefined
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('expõe a necessidade de atualização e atualiza sob demanda', () => {
    swMock.state.needRefresh = true
    const { result } = renderHook(() => useServiceWorkerUpdate())

    expect(result.current.needRefresh).toBe(true)
    expect(result.current.offlineReady).toBe(false)

    act(() => {
      result.current.update()
    })

    expect(swMock.updateServiceWorker).toHaveBeenCalledWith(true)
  })

  it('registra um breadcrumb quando o app fica pronto para uso offline', () => {
    swMock.state.offlineReady = true
    renderHook(() => useServiceWorkerUpdate())

    expect(addBreadcrumb).toHaveBeenCalledWith({
      category: 'pwa',
      message: 'app pronto para uso offline',
    })
  })

  it('registra um breadcrumb de erro quando o registro do service worker falha', () => {
    renderHook(() => useServiceWorkerUpdate())

    act(() => {
      swMock.options?.onRegisterError?.(new Error('sem conexão'))
    })

    expect(addBreadcrumb).toHaveBeenCalledWith({
      category: 'pwa',
      message: 'falha ao registrar o service worker',
      level: 'error',
      data: { error: 'Error: sem conexão' },
    })
  })

  it('verifica periodicamente se há uma nova versão do service worker', () => {
    vi.useFakeTimers()
    const update = vi.fn().mockResolvedValue(undefined)

    renderHook(() => useServiceWorkerUpdate())

    act(() => {
      swMock.options?.onRegisteredSW?.('/sw.js', { update } as unknown as ServiceWorkerRegistration)
    })

    expect(update).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(60 * 60 * 1000)
    })

    expect(update).toHaveBeenCalledTimes(1)
  })

  it('ignora o registro quando não há registration disponível', () => {
    vi.useFakeTimers()

    renderHook(() => useServiceWorkerUpdate())

    act(() => {
      swMock.options?.onRegisteredSW?.('/sw.js', null)
    })

    expect(vi.getTimerCount()).toBe(0)
  })
})
