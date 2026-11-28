import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  isGeocodingAbortError,
  searchAddress,
  type GeocodingSearchOptions,
} from '@/core/services/geocoding.service'
import type { GeocodingResult } from '@/core/types/domain'

interface GeocodeSearchState {
  query: string
  setQuery: (query: string) => void
  results: GeocodingResult[]
  isSearching: boolean
  error: string | null
  search: (query?: string, options?: GeocodingSearchOptions) => Promise<void>
  clear: () => void
}

/**
 * Busca de endereço acionada explicitamente. A requisição anterior é cancelada quando
 * uma nova busca começa, evitando respostas obsoletas e desperdício no provedor.
 */
export function useGeocodeSearch(): GeocodeSearchState {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<GeocodingResult[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const controllerRef = useRef<AbortController | null>(null)

  const clear = useCallback(() => {
    controllerRef.current?.abort()
    controllerRef.current = null
    setResults([])
    setError(null)
    setIsSearching(false)
  }, [])

  const search = useCallback(
    async (requestedQuery = query, options: GeocodingSearchOptions = {}) => {
      const normalized = requestedQuery.trim()
      if (normalized.length < 3) {
        clear()
        return
      }

      controllerRef.current?.abort()
      const controller = new AbortController()
      controllerRef.current = controller
      setIsSearching(true)
      setError(null)

      try {
        const found = await searchAddress(normalized, {
          ...options,
          signal: options.signal ?? controller.signal,
        })
        if (!controller.signal.aborted) setResults(found)
      } catch (searchError) {
        if (!isGeocodingAbortError(searchError)) {
          setError(t('common.addressSearchError'))
        }
      } finally {
        if (controllerRef.current === controller) {
          controllerRef.current = null
          setIsSearching(false)
        }
      }
    },
    [clear, query, t],
  )

  useEffect(() => {
    controllerRef.current?.abort()
    setResults([])
    setError(null)
  }, [query])

  useEffect(() => () => controllerRef.current?.abort(), [])

  return { query, setQuery, results, isSearching, error, search, clear }
}
