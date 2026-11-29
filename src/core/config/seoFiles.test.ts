import { describe, expect, it } from 'vitest'
import {
  buildRobotsTxt,
  buildSitemapXml,
  normalizePath,
  normalizeSiteUrl,
  PUBLIC_INDEXABLE_ROUTES,
} from './seoFiles'

describe('arquivos de SEO', () => {
  it('normaliza a URL do site', () => {
    expect(normalizeSiteUrl('https://exemplo.org/')).toBe('https://exemplo.org')
    expect(normalizeSiteUrl('  https://exemplo.org///  ')).toBe('https://exemplo.org')
  })

  it('normaliza os caminhos', () => {
    expect(normalizePath('privacidade')).toBe('/privacidade')
    expect(normalizePath('/eventos//abc/publico')).toBe('/eventos/abc/publico')
    expect(normalizePath('  ')).toBe('/')
  })

  it('gera robots.txt bloqueando as áreas privadas e apontando o sitemap', () => {
    const robots = buildRobotsTxt('https://militancia.lulafreire.com.br/')

    expect(robots).toContain('User-agent: *')
    expect(robots).toContain('Allow: /')
    expect(robots).toContain('Disallow: /admin')
    expect(robots).toContain('Disallow: /perfil')
    // O `$` mantém as páginas públicas de RSVP indexáveis.
    expect(robots).toContain('Disallow: /eventos$')
    expect(robots).not.toContain('Disallow: /eventos\n')
    expect(robots).toContain('Sitemap: https://militancia.lulafreire.com.br/sitemap.xml')
  })

  it('gera sitemap.xml com as rotas públicas e sem duplicatas', () => {
    const sitemap = buildSitemapXml('https://militancia.lulafreire.com.br', [
      '/privacidade',
      '/privacidade',
      'privacidade',
      '/eventos/pub-e1-spform2026/publico',
    ])

    expect(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(sitemap).toContain(
      '<loc>https://militancia.lulafreire.com.br/privacidade</loc>',
    )
    expect(sitemap).toContain(
      '<loc>https://militancia.lulafreire.com.br/eventos/pub-e1-spform2026/publico</loc>',
    )
    expect(sitemap.match(/<url>/g)).toHaveLength(2)
    expect(sitemap).toContain('</urlset>')
  })

  it('mantém a raiz com barra quando ela é publicada', () => {
    const sitemap = buildSitemapXml('https://militancia.lulafreire.com.br', ['/'])

    expect(sitemap).toContain('<loc>https://militancia.lulafreire.com.br/</loc>')
  })

  it('publica pelo menos uma rota estática indexável', () => {
    expect(PUBLIC_INDEXABLE_ROUTES.length).toBeGreaterThan(0)
  })
})
