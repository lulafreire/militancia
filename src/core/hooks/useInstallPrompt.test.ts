import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUiStore } from '@/core/stores/ui.store'
import { isIos, useInstallPrompt, useInstallPromptListener } from './useInstallPrompt'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function createInstallPromptEvent(outcome: 'accepted' | 'dismissed') {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as InstallPromptEvent
  const prompt = vi.fn(async () => undefined)

  Object.defineProperty(event, 'prompt', { value: prompt })
  Object.defineProperty(event, 'userChoice', { value: Promise.resolve({ outcome }) })

  return { event, prompt }
}

describe('useInstallPrompt (C8/PWA — captura global do beforeinstallprompt)', () => {
  beforeEach(() => {
    localStorage.clear()
    useUiStore.setState({ installBannerDismissed: false, installEvent: null })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('o ouvinte na raiz captura o evento no store global (não se perde antes do AppLayout montar)', async () => {
    const { event, prompt } = createInstallPromptEvent('accepted')
    renderHook(() => useInstallPromptListener())
    const { result } = renderHook(() => useInstallPrompt())

    act(() => {
      window.dispatchEvent(event)
    })

    // O evento continua disponível para o navegador (sem preventDefault)…
    expect(event.defaultPrevented).toBe(false)
    // …e o banner do app também pode abrir o prompt nativo.
    expect(result.current.canInstall).toBe(true)

    let outcome: 'accepted' | 'dismissed' | 'unavailable' = 'unavailable'
    await act(async () => {
      outcome = await result.current.promptInstall()
    })

    expect(outcome).toBe('accepted')
    expect(prompt).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(result.current.canInstall).toBe(false))
  })

  it('informa quando o usuário dispensa a instalação', async () => {
    const { event } = createInstallPromptEvent('dismissed')
    renderHook(() => useInstallPromptListener())
    const { result } = renderHook(() => useInstallPrompt())

    act(() => {
      window.dispatchEvent(event)
    })

    await act(async () => {
      await expect(result.current.promptInstall()).resolves.toBe('dismissed')
    })
  })

  it('remove a possibilidade de instalar depois do evento appinstalled', () => {
    const { event } = createInstallPromptEvent('accepted')
    renderHook(() => useInstallPromptListener())
    const { result } = renderHook(() => useInstallPrompt())

    act(() => {
      window.dispatchEvent(event)
    })
    expect(result.current.canInstall).toBe(true)

    act(() => {
      window.dispatchEvent(new Event('appinstalled'))
    })

    expect(result.current.canInstall).toBe(false)
  })

  it('respeita o descarte persistido do banner', () => {
    const { event } = createInstallPromptEvent('accepted')
    renderHook(() => useInstallPromptListener())
    const { result } = renderHook(() => useInstallPrompt())

    act(() => {
      window.dispatchEvent(event)
    })
    expect(result.current.canInstall).toBe(true)

    act(() => {
      result.current.dismiss()
    })

    expect(result.current.canInstall).toBe(false)
    expect(useUiStore.getState().installBannerDismissed).toBe(true)
  })

  it('retorna unavailable quando não existe prompt pendente', async () => {
    const { result } = renderHook(() => useInstallPrompt())

    await expect(result.current.promptInstall()).resolves.toBe('unavailable')
  })

  it('detecta iOS (onde o evento nativo não existe e a instalação é manual)', () => {
    expect(isIos()).toBe(false)

    const original = navigator.userAgent
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'iPhone; CPU iPhone OS 17_0 like Mac OS X',
    })
    expect(isIos()).toBe(true)
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: original })
  })
})
