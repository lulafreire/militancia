/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

/** Versão da aplicação (package.json), injetada pelo `define` do Vite. */
declare const __APP_VERSION__: string

interface ImportMetaEnv {
  readonly VITE_USE_MOCKS?: string
  readonly VITE_API_BASE_URL?: string
  readonly VITE_PARTY_NAME?: string
  readonly VITE_TILE_PROVIDER?: string
  readonly VITE_MAPTILER_KEY?: string
  readonly VITE_VAPID_PUBLIC_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
