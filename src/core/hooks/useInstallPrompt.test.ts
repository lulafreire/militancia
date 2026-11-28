import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUiStore } from '@/core/stores/ui.store'
import { useInstallPrompt } from './useInstallPrompt'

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

describe('useInstallPrompt', () => {
  beforeEach(() => {
    localStorage.clear()
    useUiStore.setState({ installBannerDismissed: false })
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('captura o evento de instalação e permite abrir o prompt nativo', async () => {
    const { event, prompt } = createInstallPromptEvent('accepted')
    const { result, unmount } = renderHook(() => useInstallPrompt())

    act(() => {
      window.dispatchEvent(event)
    })

    expect(event.defaultPrevented).toBe(true)
    expect(result.current.canInstall).toBe(true)

    let outcome: 'accepted' | 'dismissed' | 'unavailable' = 'unavailable'
    await act(async () => {
      outcome = await result.current.promptInstall()
    })

    expect(outcome).toBe('accepted')
    expect(prompt).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(result.current.canInstall).toBe(false))
    unmount()
  })

  it('informa quando o usuário dispensa a instalação', async () => {
    const { event } = createInstallPromptEvent('dismissed')
    const { result, unmount } = renderHook(() => useInstallPrompt())

    act(() => {
      window.dispatchEvent(event)
    })

    await act(async () => {
      await expect(result.current.promptInstall()).resolves.toBe('dismissed')
    })

    unmount()
  })

  it('remove a possibilidade de instalar depois do evento appinstalled', () => {
    const { event } = createInstallPromptEvent('accepted')
    const { result, unmount } = renderHook(() => useInstallPrompt())

    act(() => {
      window.dispatchEvent(event)
    })
    expect(result.current.canInstall).toBe(true)

    act(() => {
      window.dispatchEvent(new Event('appinstalled'))
    })

    expect(result.current.canInstall).toBe(false)
    unmount()
  })

  it('respeita o descarte persistido do banner', () => {
    const { event } = createInstallPromptEvent('accepted')
    const { result, unmount } = renderHook(() => useInstallPrompt())

    act(() => {
      window.dispatchEvent(event)
    })
    expect(result.current.canInstall).toBe(true)

    act(() => {
      result.current.dismiss()
    })

    expect(result.current.canInstall).toBe(false)
    expect(useUiStore.getState().installBannerDismissed).toBe(true)
    unmount()
  })

  it('retorna unavailable quando não existe prompt pendente', async () => {
    const { result, unmount } = renderHook(() => useInstallPrompt())

    await expect(result.current.promptInstall()).resolves.toBe('unavailable')
    unmount()
  })
})
