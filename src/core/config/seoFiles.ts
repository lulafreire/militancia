/**
 * Geração dos arquivos de SEO (`robots.txt` e `sitemap.xml`).
 *
 * As rotas indexáveis e as regras de bloqueio ficam centralizadas aqui para que
 * o build (plugin do Vite), o servidor de desenvolvimento e os testes usem
 * exatamente a mesma fonte de verdade.
 */

/** Rotas estáticas públicas que podem ser indexadas. */
export const PUBLIC_INDEXABLE_ROUTES = ['/privacidade'] as const

/**
 * Rotas privadas. O `$` limita o bloqueio ao caminho exato, de modo que as
 * páginas públicas de RSVP (`/eventos/<token>/publico`) continuem indexáveis.
 */
export const PRIVATE_ROUTES = [
  '/admin',
  '/perfil',
  '/onboarding',
  '/feed',
  '/mapa',
  '/diretorio',
  '/login',
  '/cadastro',
  '/esqueci-senha',
  '/redefinir-senha',
  '/verificar-email',
  '/offline',
  '/eventos$',
] as const

/** Remove a barra final para não duplicar separadores ao montar as URLs. */
export function normalizeSiteUrl(siteUrl: string): string {
  return siteUrl.trim().replace(/\/+$/, '')
}

/** Garante que o caminho comece com `/` e não tenha barras duplicadas. */
export function normalizePath(path: string): string {
  const trimmed = path.trim()
  if (!trimmed) return '/'
  const withSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return withSlash.replace(/\/{2,}/g, '/')
}

/**
 * Monta o `robots.txt`.
 * O sitemap é declarado no final, como recommendam os buscadores.
 */
export function buildRobotsTxt(siteUrl: string): string {
  const base = normalizeSiteUrl(siteUrl)
  const lines = [
    'User-agent: *',
    'Allow: /',
    ...PRIVATE_ROUTES.map((route) => `Disallow: ${route}`),
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ]
  return lines.join('\n')
}

/** Monta o `sitemap.xml` com as rotas públicas indexáveis. */
export function buildSitemapXml(siteUrl: string, paths: string[]): string {
  const base = normalizeSiteUrl(siteUrl)
  const uniquePaths = [...new Set(paths.map(normalizePath))]
  const urls = uniquePaths
    .map((path) => {
      const location = path === '/' ? `${base}/` : `${base}${path}`
      return [
        '  <url>',
        `    <loc>${location}</loc>`,
        '    <changefreq>weekly</changefreq>',
        '    <priority>0.7</priority>',
        '  </url>',
      ].join('\n')
    })
    .join('\n')

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    '</urlset>',
    '',
  ].join('\n')
}
