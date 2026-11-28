import { useEffect, useState } from 'react'
import { isMediaRef, resolveMediaUrl } from '@/core/services/mediaStorage.service'

/**
 * Resolve a URL de exibição de uma mídia.
 * Referências locais (`mock-media://`) são buscadas no IndexedDB e convertidas
 * em data URL; URLs normais são devolvidas como estão.
 */
export function useMediaUrl(reference?: string): string | undefined {
  const [url, setUrl] = useState<string | undefined>(reference)

  useEffect(() => {
    let active = true

    if (!reference) {
      setUrl(undefined)
      return () => {
        active = false
      }
    }

    if (!isMediaRef(reference)) {
      setUrl(reference)
      return () => {
        active = false
      }
    }

    void resolveMediaUrl(reference)
      .then((resolved) => {
        if (active) setUrl(resolved ?? undefined)
      })
      .catch(() => {
        if (active) setUrl(undefined)
      })

    return () => {
      active = false
    }
  }, [reference])

  return url
}
