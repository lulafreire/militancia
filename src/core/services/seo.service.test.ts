import { beforeEach, describe, expect, it } from 'vitest'
import { appConfig } from '@/core/config/appConfig'
import {
  applyPageMeta,
  buildPublicEventCanonicalUrl,
  resetPageMeta,
} from './seo.service'

function metaContent(selector: string): string | null {
  return document.head.querySelector<HTMLMetaElement>(selector)?.getAttribute('content') ?? null
}

describe('seo.service', () => {
  beforeEach(() => {
    document.head.innerHTML = ''
    document.title = ''
  })

  it('aplica título, descrição e tags Open Graph', () => {
    applyPageMeta({
      title: 'Plenária Estadual',
      description: 'Encontro de militantes',
      url: 'https://militancia.lulafreire.com.br/eventos/e1/publico',
      image: 'https://militancia.lulafreire.com.br/og.png',
      type: 'article',
    })

    expect(document.title).toBe('Plenária Estadual')
    expect(metaContent('meta[name="description"]')).toBe('Encontro de militantes')
    expect(metaContent('meta[property="og:title"]')).toBe('Plenária Estadual')
    expect(metaContent('meta[property="og:description"]')).toBe('Encontro de militantes')
    expect(metaContent('meta[property="og:type"]')).toBe('article')
    expect(metaContent('meta[property="og:site_name"]')).toBe(appConfig.appName)
    expect(metaContent('meta[property="og:locale"]')).toBe('pt_BR')
    expect(metaContent('meta[name="twitter:card"]')).toBe('summary_large_image')
    expect(metaContent('meta[name="twitter:title"]')).toBe('Plenária Estadual')
    expect(metaContent('meta[property="og:image"]')).toBe('https://militancia.lulafreire.com.br/og.png')
    expect(metaContent('meta[name="twitter:image"]')).toBe('https://militancia.lulafreire.com.br/og.png')
  })

  it('publica a URL canônica', () => {
    applyPageMeta({ title: 'Evento', description: 'Descrição', url: 'https://exemplo.org/e' })

    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    expect(canonical?.getAttribute('href')).toBe('https://exemplo.org/e')
    expect(metaContent('meta[property="og:url"]')).toBe('https://exemplo.org/e')
  })

  it('usa a URL atual quando não há URL canônica informada', () => {
    applyPageMeta({ title: 'Evento', description: 'Descrição' })

    const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    expect(canonical?.getAttribute('href')).toBe(window.location.href)
  })

  it('atualiza as tags sem duplicar elementos', () => {
    applyPageMeta({ title: 'Primeiro', description: 'A', image: 'https://exemplo.org/a.png' })
    applyPageMeta({ title: 'Segundo', description: 'B' })

    expect(document.head.querySelectorAll('meta[property="og:title"]')).toHaveLength(1)
    expect(metaContent('meta[property="og:title"]')).toBe('Segundo')
    // Sem imagem, a tag gerenciada é removida.
    expect(metaContent('meta[property="og:image"]')).toBeNull()
    expect(metaContent('meta[name="twitter:image"]')).toBeNull()
  })

  it('marca a página como noindex quando solicitado', () => {
    applyPageMeta({ title: 'Área logada', description: 'Privado', noIndex: true })

    expect(metaContent('meta[name="robots"]')).toBe('noindex,nofollow')
  })

  it('remove o noindex ao voltar para uma página pública', () => {
    applyPageMeta({ title: 'Área logada', description: 'Privado', noIndex: true })
    applyPageMeta({ title: 'Pública', description: 'Público' })

    expect(metaContent('meta[name="robots"]')).toBeNull()
  })

  it('restaura as meta tags padrão', () => {
    applyPageMeta({ title: 'Evento', description: 'Descrição', noIndex: true })
    resetPageMeta()

    expect(document.title).toBe(`${appConfig.appName} — ${appConfig.partyName}`)
    expect(metaContent('meta[name="description"]')).toBe(appConfig.partyName)
    expect(metaContent('meta[name="robots"]')).toBeNull()
  })

  it('monta a URL canônica do evento público', () => {
    expect(buildPublicEventCanonicalUrl('pub-e1')).toBe(
      `${appConfig.observability.siteUrl}/eventos/pub-e1/publico`,
    )
  })
})
