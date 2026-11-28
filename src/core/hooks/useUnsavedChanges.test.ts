import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useUnsavedChanges } from './useUnsavedChanges'

describe('useUnsavedChanges', () => {
  afterEach(() => cleanup())

  it('avisa antes de recarregar quando há alterações', () => {
    renderHook(() => useUnsavedChanges(true))
    const event = new Event('beforeunload', { cancelable: true })

    window.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })

  it('não bloqueia o navegador quando o formulário está limpo', () => {
    renderHook(() => useUnsavedChanges(false))
    const event = new Event('beforeunload', { cancelable: true })

    window.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
  })
})
