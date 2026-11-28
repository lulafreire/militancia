import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useOnlineStatus } from './useOnlineStatus'

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value })
}

describe('useOnlineStatus', () => {
  beforeEach(() => {
    setOnline(true)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('começa online quando o navegador tem conexão', () => {
    const { result } = renderHook(() => useOnlineStatus())

    expect(result.current).toBe(true)
  })

  it('começa offline quando o navegador está sem conexão', () => {
    setOnline(false)

    const { result } = renderHook(() => useOnlineStatus())

    expect(result.current).toBe(false)
  })

  it('fica offline quando a conexão cai', () => {
    const { result } = renderHook(() => useOnlineStatus())

    act(() => {
      window.dispatchEvent(new Event('offline'))
    })

    expect(result.current).toBe(false)
  })

  it('volta a ficar online quando a conexão é restabelecida', () => {
    const { result } = renderHook(() => useOnlineStatus())

    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(result.current).toBe(false)

    act(() => {
      window.dispatchEvent(new Event('online'))
    })

    expect(result.current).toBe(true)
  })

  it('remove os ouvintes ao desmontar', () => {
    const { result, unmount } = renderHook(() => useOnlineStatus())

    unmount()

    act(() => {
      window.dispatchEvent(new Event('offline'))
    })

    expect(result.current).toBe(true)
  })
})
