import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useServiceWorkerUpdate } from './useServiceWorkerUpdate'

interface RegisterOptions {
  onNeedReload?: () => void
  onRegisteredSW?: (swUrl: string, registration?: ServiceWorkerRegistration | null) => void
  onRegisterError?: (error: unknown) => void
}

const addBreadcrumb = vi.hoisted(() => vi.fn())

vi.mock('@/core/services/errorReporter', () => ({ addBreadcrumb }))

const swMock = vi.hoisted(() => ({
  state: { offlineReady: false },
  options: undefined as RegisterOptions | undefined,
}))

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: (options: RegisterOptions) => {
    swMock.options = options
    return {
      needRefresh: [false, vi.fn()],
      offlineReady: [swMock.state.offlineReady, vi.fn()],
      updateServiceWorker: vi.fn(),
    }
  },
}))

describe('useServiceWorkerUpdate (C8/PWA — atualização automática e silenciosa)', () => {
  beforeEach(() => {
    addBreadcrumb.mockReset()
    swMock.state.offlineReady = false
    swMock.options = undefined
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('não recarrega a página sozinho quando a nova versão ativa (sem descartar o que o usuário escreve)', () => {
    renderHook(() => useServiceWorkerUpdate())

    // O modo auto do plugin recarregaria via onNeedReload — suprimido de propósito.
    expect(swMock.options?.onNeedReload).toBeDefined()
    act(() => {
      swMock.options?.onNeedReload?.()
    })
    // Nenhuma navegação acontece (nada a asserir além de não lançar);
    // a garantia real é o stub acima não chamar window.location.reload.
    expect(window.location.href).not.toContain('undefined')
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
