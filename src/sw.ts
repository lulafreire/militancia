/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { ExpirationPlugin } from 'workbox-expiration'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching'
import { registerRoute, NavigationRoute } from 'workbox-routing'
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies'

declare const self: ServiceWorkerGlobalScope

/**
 * Service Worker do Militância Conectada.
 *
 * Responsabilidades:
 * - precache da casca do app (as rotas em lazy loading entram no cache sob demanda);
 * - runtime cache **apenas** de tiles do mapa e imagens públicas (nunca de
 *   respostas autenticadas da API — segurança/LGPD);
 * - fallback offline standalone (`/offline.html`), que funciona mesmo sem o
 *   bundle da SPA;
 * - clique em notificação push abre a tela correta do app;
 * - sincronização em segundo plano da fila de mutações offline.
 *
 * A atualização é **automática e silenciosa** (C8/PWA — decisão pós-sprint): o
 * novo SW ativa sozinho (`skipWaiting` no install) e o app em execução continua
 * no JS já carregado — a casca é network-first e os assets são content-hashed,
 * então cada visita já roda a versão nova sem prompt e sem recarregar no meio
 * de uma ação. (O prompt manual entrava em loop: com vários deploys seguidos, o
 * navegador ficava N versões atrás e cada clique avançava só uma.)
 */

// Ativação automática da nova versão do SW (sem waiting).
self.addEventListener('install', () => {
  void self.skipWaiting()
})

clientsClaim()

// ---------------------------------------------------------------------------
// Precache da casca
// ---------------------------------------------------------------------------
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

const OFFLINE_FALLBACK = '/offline.html'
const APP_SHELL = '/index.html'

// ---------------------------------------------------------------------------
// Fallback offline: página HTML independente da SPA
// ---------------------------------------------------------------------------
const offlineHandler = createHandlerBoundToURL(OFFLINE_FALLBACK)

registerRoute(
  new NavigationRoute(async (options) => {
    try {
      const response = await fetch(options.request)
      if (response && response.status === 200) return response
    } catch {
      // Sem rede: cai no fallback abaixo.
    }

    // A casca do app é preferida (mantém o roteador e o modo offline completo).
    const shell = await caches.match(APP_SHELL)
    if (shell) return shell

    // Sem casca em cache: entrega a página offline standalone.
    return offlineHandler(options)
  }),
)

// ---------------------------------------------------------------------------
// Runtime cache (somente recursos públicos)
// ---------------------------------------------------------------------------
registerRoute(
  ({ url }) => url.origin === 'https://tile.openstreetmap.org',
  new CacheFirst({
    cacheName: 'osm-tiles',
    plugins: [
      new ExpirationPlugin({ maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 14 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
)

registerRoute(
  ({ url }) => url.origin === 'https://api.maptiler.com',
  new CacheFirst({
    cacheName: 'maptiler-tiles',
    plugins: [
      new ExpirationPlugin({ maxEntries: 600, maxAgeSeconds: 60 * 60 * 24 * 14 }),
      new CacheableResponsePlugin({ statuses: [0, 200] }),
    ],
  }),
)

registerRoute(
  ({ request, url }) =>
    request.destination === 'image' &&
    !url.pathname.startsWith('/api/') &&
    !url.origin.startsWith(self.location.origin),
  new StaleWhileRevalidate({
    cacheName: 'images',
    plugins: [new ExpirationPlugin({ maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 7 })],
  }),
)

// ---------------------------------------------------------------------------
// Push notifications
// ---------------------------------------------------------------------------
self.addEventListener('push', (event) => {
  const fallbackTitle = 'Militância Conectada'
  let payload: { title?: string; body?: string; url?: string; tag?: string } = {}

  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data?.text() }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title ?? fallbackTitle, {
      body: payload.body ?? '',
      tag: payload.tag ?? 'militancia',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: payload.url ?? '/feed' },
      lang: 'pt-BR',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = (event.notification.data as { url?: string })?.url ?? '/feed'

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })
      for (const client of windowClients) {
        if ('focus' in client) {
          await client.focus()
          if ('postMessage' in client) {
            client.postMessage({ type: 'navigate', url: target })
          }
          return
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(target)
      }
    })(),
  )
})

// ---------------------------------------------------------------------------
// Sincronização em segundo plano da fila offline
// ---------------------------------------------------------------------------
self.addEventListener('sync', (event) => {
  const syncEvent = event as ExtendableEvent & { tag: string }
  if (syncEvent.tag !== 'militancia-sync') return

  syncEvent.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of windowClients) {
        client.postMessage({ type: 'flush-offline-queue' })
      }
    })(),
  )
})

export {}
