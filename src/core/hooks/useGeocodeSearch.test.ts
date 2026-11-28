import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useGeocodeSearch } from './useGeocodeSearch'

const searchAddress = vi.hoisted(() => vi.fn())

vi.mock('@/core/services/geocoding.service', () => ({
  searchAddress,
  isGeocodingAbortError: (error: unknown) =>
    error instanceof DOMException ? error.name === 'AbortError' : false,
}))

const results = [
  { label: 'Praça da Sé, São Paulo - SP', lat: -23.55, lng: -46.63 },
  { label: 'Copacabana, Rio de Janeiro - RJ', lat: -22.97, lng: -43.18 },
]

describe('useGeocodeSearch', () => {
  beforeEach(() => {
    searchAddress.mockReset()
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('não busca endereços com menos de três caracteres', async () => {
    const { result } = renderHook(() => useGeocodeSearch())

    await act(async () => {
      await result.current.search('ab')
    })

    expect(searchAddress).not.toHaveBeenCalled()
    expect(result.current.results).toEqual([])
    expect(result.current.isSearching).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('busca o endereço informado e guarda os resultados', async () => {
    searchAddress.mockResolvedValue(results)
    const { result } = renderHook(() => useGeocodeSearch())

    await act(async () => {
      await result.current.search('  Praça da Sé  ')
    })

    expect(searchAddress).toHaveBeenCalledTimes(1)
    expect(searchAddress.mock.calls[0][0]).toBe('Praça da Sé')
    expect(result.current.results).toEqual(results)
    expect(result.current.isSearching).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('indica que a busca está em andamento', async () => {
    let resolveSearch: (value: typeof results) => void = () => undefined
    searchAddress.mockReturnValue(
      new Promise<typeof results>((resolve) => {
        resolveSearch = resolve
      }),
    )

    const { result } = renderHook(() => useGeocodeSearch())

    let pending: Promise<void> = Promise.resolve()
    act(() => {
      pending = result.current.search('Praça da Sé')
    })

    expect(result.current.isSearching).toBe(true)

    await act(async () => {
      resolveSearch(results)
      await pending
    })

    expect(result.current.isSearching).toBe(false)
    expect(result.current.results).toEqual(results)
  })

  it('cancela a busca anterior quando uma nova começa', async () => {
    searchAddress.mockImplementation(() => new Promise(() => undefined))
    const { result } = renderHook(() => useGeocodeSearch())

    act(() => {
      void result.current.search('Praça da Sé')
    })

    const firstSignal = searchAddress.mock.calls[0][1].signal as AbortSignal
    expect(firstSignal.aborted).toBe(false)

    act(() => {
      void result.current.search('Copacabana')
    })

    const secondSignal = searchAddress.mock.calls[1][1].signal as AbortSignal
    expect(firstSignal.aborted).toBe(true)
    expect(secondSignal.aborted).toBe(false)
  })

  it('usa o sinal de cancelamento informado pelo chamador', async () => {
    searchAddress.mockResolvedValue([])
    const controller = new AbortController()
    const { result } = renderHook(() => useGeocodeSearch())

    await act(async () => {
      await result.current.search('Praça da Sé', { signal: controller.signal })
    })

    expect(searchAddress.mock.calls[0][1].signal).toBe(controller.signal)
  })

  it('não exibe erro quando a busca é cancelada', async () => {
    searchAddress.mockRejectedValue(new DOMException('cancelada', 'AbortError'))
    const { result } = renderHook(() => useGeocodeSearch())

    await act(async () => {
      await result.current.search('Praça da Sé')
    })

    expect(result.current.error).toBeNull()
    expect(result.current.isSearching).toBe(false)
  })

  it('mostra mensagem de erro quando a busca falha', async () => {
    searchAddress.mockRejectedValue(new Error('serviço indisponível'))
    const { result } = renderHook(() => useGeocodeSearch())

    await act(async () => {
      await result.current.search('Praça da Sé')
    })

    expect(result.current.error).toBe('Não foi possível buscar o endereço. Tente novamente.')
    expect(result.current.results).toEqual([])
  })

  it('limpa resultados e erros quando a busca é cancelada pelo usuário', async () => {
    searchAddress.mockResolvedValue(results)
    const { result } = renderHook(() => useGeocodeSearch())

    await act(async () => {
      await result.current.search('Praça da Sé')
    })
    expect(result.current.results).toHaveLength(2)

    act(() => {
      result.current.clear()
    })

    expect(result.current.results).toEqual([])
    expect(result.current.error).toBeNull()
    expect(result.current.isSearching).toBe(false)
  })

  it('descarta os resultados quando a consulta muda', async () => {
    searchAddress.mockResolvedValue(results)
    const { result } = renderHook(() => useGeocodeSearch())

    await act(async () => {
      await result.current.search('Praça da Sé')
    })
    expect(result.current.results).toHaveLength(2)

    act(() => {
      result.current.setQuery('Copacabana')
    })

    await waitFor(() => {
      expect(result.current.results).toEqual([])
    })
  })
})
