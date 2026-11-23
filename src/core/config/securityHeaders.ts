// Cabeçalhos de segurança (fonte única).
// `vercel.json` e `firebase.json` duplicam estes valores em produção;
// `vite.config.ts` os aplica no `npm run preview`.
// O teste `securityHeaders.test.ts` garante que tudo permaneça sincronizado.
//
// Origens externas permitidas em `connect-src`:
// - tiles e estilo do OpenStreetMap/MapTiler (mapa)
// - Nominatim (busca de endereço)
// Ao publicar com a API real em outra origem, adicione-a em `connect-src`
// nos arquivos de hospedagem e no `vite.config.ts`.
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self'",
  // 'unsafe-inline' é exigido pelo emotion/MUI (injeção de <style> e estilos inline).
  "style-src 'self' 'unsafe-inline'",
  // https: cobre avatares com URL externa escolhida pelo militante.
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  // blob: é usado pelo worker do MapLibre.
  "worker-src 'self' blob:",
  "connect-src 'self' https://nominatim.openstreetmap.org https://tile.openstreetmap.org https://api.maptiler.com",
  "manifest-src 'self'",
].join('; ')

export const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self), payment=(), usb=()',
  'X-Frame-Options': 'DENY',
}
