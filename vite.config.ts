/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { SECURITY_HEADERS } from './src/core/config/securityHeaders'
import {
  buildRobotsTxt,
  buildSitemapXml,
  PUBLIC_INDEXABLE_ROUTES,
} from './src/core/config/seoFiles'
import { eventsSeed } from './src/mocks/data/events'
import { apiDevPlugin } from './server/dev/apiDevPlugin'

const DEFAULT_SITE_URL = 'https://militancia.lulafreire.com.br'

/** Rotas públicas de RSVP conhecidas no build (tokens dos eventos semeados). */
const PUBLIC_EVENT_PATHS = eventsSeed.map(
  (event) => `/eventos/${event.publicToken}/publico`,
)

/**
 * Publica `robots.txt` e `sitemap.xml` usando `VITE_SITE_URL`.
 *
 * - Em desenvolvimento, o middleware responde os dois arquivos.
 * - No build, os arquivos são gravados em `dist/` depois da cópia de `public/`,
 *   para que a URL canônica do ambiente de produção seja sempre a correta.
 */
function seoFilesPlugin(env: Record<string, string>): Plugin {
  const siteUrl = (env.VITE_SITE_URL || DEFAULT_SITE_URL).trim().replace(/\/+$/, '')
  const robots = buildRobotsTxt(siteUrl)
  const sitemap = buildSitemapXml(siteUrl, [...PUBLIC_INDEXABLE_ROUTES, ...PUBLIC_EVENT_PATHS])

  let outDir = 'dist'

  return {
    name: 'militancia:seo-files',
    configResolved(config) {
      outDir = config.build.outDir
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = (request.url ?? '').split('?')[0]
        if (url === '/robots.txt') {
          response.setHeader('Content-Type', 'text/plain; charset=utf-8')
          response.end(robots)
          return
        }
        if (url === '/sitemap.xml') {
          response.setHeader('Content-Type', 'application/xml; charset=utf-8')
          response.end(sitemap)
          return
        }
        next()
      })
    },
    // Executa depois da cópia de `public/` para sobrescrever os arquivos padrão.
    closeBundle() {
      const target = resolve(process.cwd(), outDir)
      writeFileSync(resolve(target, 'robots.txt'), robots, 'utf8')
      writeFileSync(resolve(target, 'sitemap.xml'), sitemap, 'utf8')
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')

  return {
    plugins: [
      react(),
      seoFilesPlugin(env),
      // A API sobe no mesmo dev server (mesma origem do front), como em produção.
      apiDevPlugin(mode),
      VitePWA({
        // SW sob controle do usuário: a nova versão só é ativada após a confirmação.
        strategies: 'injectManifest',
        srcDir: 'src',
        filename: 'sw.ts',
        registerType: 'prompt',
        injectRegister: false,
        includeAssets: ['favicon.png', 'icons/apple-touch-icon.png', 'offline.html'],
        manifest: {
          name: 'Militância Conectada',
          short_name: 'Militância',
          description:
            'Rede de mobilização do partido: feed, eventos, diretório e mapa de militantes.',
          lang: 'pt-BR',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          theme_color: '#C62828',
          background_color: '#ffffff',
          categories: ['social', 'politics'],
          icons: [
            {
              src: '/icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/icons/maskable-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: '/icons/maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // A lista de arquivos do precache é gerada a partir do manifesto do
          // Service Worker customizado (`src/sw.ts`).
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        },
        devOptions: { enabled: false },
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    preview: {
      // Reproduz em `npm run preview` os cabeçalhos de produção (vercel.json/firebase.json).
      headers: SECURITY_HEADERS,
    },
    build: {
      // As rotas já são lazy. O chunking automático do Rollup preserva essa
      // separação sem criar dependências circulares entre mapa, gráficos e entrada.
      // O maior chunk é o vendor do MapLibre, executado somente nas rotas de mapa.
      chunkSizeWarningLimit: 1100,
      rollupOptions: {
        output: {
          // Evita dezenas de requisições para ícones/componentes minúsculos.
          experimentalMinChunkSize: 10_000,
        },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      restoreMocks: true,
      css: false,
      // Os testes do servidor (`server/**`, `api/**` e `tests/**`) usam
      // `// @vitest-environment node`, porque precisam da Web Platform nativa
      // (Request/Response) e do ambiente Node.
      include: [
        'src/**/*.test.{ts,tsx}',
        'server/**/*.test.ts',
        'api/**/*.test.ts',
        'tests/**/*.test.ts',
      ],
      // Silencia o logger da API durante os testes (ver `server/lib/logger.ts`).
      env: { LOG_LEVEL: 'error' },
      // Suíte com muitos testes de componente: 15 s evita falsos negativos em
      // máquinas mais lentas (CI) sem mascarar travamentos reais.
      testTimeout: 15_000,
      hookTimeout: 15_000,
      coverage: {
        provider: 'v8',
        reporter: ['text', 'html', 'lcov'],
        include: ['src/**/*.{ts,tsx}', 'server/**/*.ts', 'api/**/*.ts'],
        exclude: [
          'src/**/*.test.{ts,tsx}',
          'src/test/**',
          'src/main.tsx',
          'src/vite-env.d.ts',
          'src/types/**',
          'server/**/*.test.ts',
          'api/**/*.test.ts',
          'tests/**/*.test.ts',
        ],
        thresholds: {
          statements: 70,
          branches: 70,
          functions: 70,
          lines: 70,
        },
      },
    },
  }
})
