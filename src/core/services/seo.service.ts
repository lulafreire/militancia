import { appConfig } from '@/core/config/appConfig'

/**
 * Meta tags para compartilhamento e SEO.
 *
 * A aplicação é uma SPA: o `index.html` traz as tags padrão e cada página
 * pública atualiza as tags em tempo de execução (Open Graph/Twitter/canonical).
 * Em produção, um proxy/edge pode pré-renderizar essas tags para crawlers.
 */

export interface PageMeta {
  title: string
  description: string
  /** URL canônica da página (absoluta). */
  url?: string
  /** URL absoluta da imagem usada no preview. */
  image?: string
  /** Impede a indexação da página (ex.: área logada). */
  noIndex?: boolean
  type?: 'website' | 'article'
}

const MANAGED_ATTRIBUTE = 'data-seo-managed'

function upsertMeta(selector: string, attribute: 'name' | 'property', key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(selector)
  if (!element) {
    element = document.createElement('meta')
    element.setAttribute(attribute, key)
    element.setAttribute(MANAGED_ATTRIBUTE, 'true')
    document.head.appendChild(element)
  }
  element.setAttribute('content', content)
}

function upsertLink(rel: string, href: string) {
  let element = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)
  if (!element) {
    element = document.createElement('link')
    element.setAttribute('rel', rel)
    element.setAttribute(MANAGED_ATTRIBUTE, 'true')
    document.head.appendChild(element)
  }
  element.setAttribute('href', href)
}

function removeManagedMeta(key: string, attribute: 'name' | 'property') {
  document.head
    .querySelectorAll<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
    .forEach((element) => {
      if (element.getAttribute(MANAGED_ATTRIBUTE) === 'true') element.remove()
    })
}

/** Aplica as meta tags da página atual. */
export function applyPageMeta(meta: PageMeta): void {
  if (typeof document === 'undefined') return

  document.title = meta.title

  upsertMeta('meta[name="description"]', 'name', 'description', meta.description)
  upsertMeta('meta[property="og:title"]', 'property', 'og:title', meta.title)
  upsertMeta('meta[property="og:description"]', 'property', 'og:description', meta.description)
  upsertMeta('meta[property="og:type"]', 'property', 'og:type', meta.type ?? 'website')
  upsertMeta('meta[property="og:site_name"]', 'property', 'og:site_name', appConfig.appName)
  upsertMeta('meta[property="og:locale"]', 'property', 'og:locale', 'pt_BR')
  upsertMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image')
  upsertMeta('meta[name="twitter:title"]', 'name', 'twitter:title', meta.title)
  upsertMeta('meta[name="twitter:description"]', 'name', 'twitter:description', meta.description)

  const canonical = meta.url ?? (typeof window !== 'undefined' ? window.location.href : undefined)
  if (canonical) {
    upsertMeta('meta[property="og:url"]', 'property', 'og:url', canonical)
    upsertLink('canonical', canonical)
  }

  if (meta.image) {
    upsertMeta('meta[property="og:image"]', 'property', 'og:image', meta.image)
    upsertMeta('meta[name="twitter:image"]', 'name', 'twitter:image', meta.image)
  } else {
    removeManagedMeta('og:image', 'property')
    removeManagedMeta('twitter:image', 'name')
  }

  if (meta.noIndex) {
    upsertMeta('meta[name="robots"]', 'name', 'robots', 'noindex,nofollow')
  } else {
    removeManagedMeta('robots', 'name')
  }
}

/** Restaura as meta tags padrão do app (usado ao sair de uma página pública). */
export function resetPageMeta(): void {
  if (typeof document === 'undefined') return
  document.title = `${appConfig.appName} — ${appConfig.partyName}`
  upsertMeta('meta[name="description"]', 'name', 'description', appConfig.partyName)
  removeManagedMeta('robots', 'name')
  removeManagedMeta('og:image', 'property')
  removeManagedMeta('twitter:image', 'name')
}

/** Monta a URL absoluta de um evento público (usada em preview e sitemap). */
export function buildPublicEventCanonicalUrl(publicToken: string): string {
  return `${appConfig.observability.siteUrl}/eventos/${publicToken}/publico`
}
