import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useMediaUrl } from './useMediaUrl'

const resolveMediaUrl = vi.hoisted(() => vi.fn())

vi.mock('@/core/services/mediaStorage.service', () => ({
  isMediaRef: (value: string) => value.startsWith('mock-media://'),
  resolveMediaUrl,
}))

describe('useMediaUrl', () => {
  beforeEach(() => {
    resolveMediaUrl.mockReset()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('devolve a URL normal sem consultar o armazenamento local', () => {
    const { result } = renderHook(() => useMediaUrl('https://cdn.test/foto.jpg'))

    expect(result.current).toBe('https://cdn.test/foto.jpg')
    expect(resolveMediaUrl).not.toHaveBeenCalled()
  })

  it('devolve undefined quando não há referência', () => {
    const { result } = renderHook(() => useMediaUrl())

    expect(result.current).toBeUndefined()
    expect(resolveMediaUrl).not.toHaveBeenCalled()
  })

  it('resolve a referência local para uma data URL', async () => {
    resolveMediaUrl.mockResolvedValue('data:image/png;base64,QUJD')
    const { result } = renderHook(() => useMediaUrl('mock-media://media-1'))

    await waitFor(() => {
      expect(result.current).toBe('data:image/png;base64,QUJD')
    })
    expect(resolveMediaUrl).toHaveBeenCalledWith('mock-media://media-1')
  })

  it('devolve undefined quando a mídia local não existe', async () => {
    resolveMediaUrl.mockResolvedValue(null)
    const { result } = renderHook(() => useMediaUrl('mock-media://media-1'))

    await waitFor(() => {
      expect(result.current).toBeUndefined()
    })
  })

  it('devolve undefined quando a leitura da mídia falha', async () => {
    resolveMediaUrl.mockRejectedValue(new Error('IndexedDB indisponível'))
    const { result } = renderHook(() => useMediaUrl('mock-media://media-1'))

    await waitFor(() => {
      expect(result.current).toBeUndefined()
    })
  })

  it('atualiza a URL quando a referência muda', async () => {
    resolveMediaUrl.mockResolvedValue('data:image/png;base64,QUJD')
    const { result, rerender } = renderHook(({ reference }) => useMediaUrl(reference), {
      initialProps: { reference: 'mock-media://media-1' as string | undefined },
    })

    await waitFor(() => {
      expect(result.current).toBe('data:image/png;base64,QUJD')
    })

    rerender({ reference: 'https://cdn.test/foto.jpg' })

    await waitFor(() => {
      expect(result.current).toBe('https://cdn.test/foto.jpg')
    })
  })
})
