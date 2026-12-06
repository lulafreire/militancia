import type { Plugin } from 'vite'
import { loadEnv } from 'vite'
import { createApiHandler } from '../app.js'
import { sendWebResponse, toWebRequest } from '../lib/httpAdapter.js'

/**
 * Sobe a API no dev server do Vite, no mesmo domínio do front.
 *
 * Reproduz a topologia de produção (ADR 0004): a API responde em `/api` na mesma origem
 * do front, o que dispensa CORS e permite o cookie `httpOnly`/`SameSite=Lax` do refresh
 * token funcionar igual em dev e em produção.
 *
 * Sem esse plugin, o dev local apontaria para outra porta (ou para a API já implantada
 * na Vercel), e o front não poderia ser desenvolvido contra o backend em edição.
 */

/** Prefixo público da API (mesmo de `server/app.ts`). */
const API_PREFIX = '/api'

/** Variáveis do servidor lidas do arquivo de ambiente no desenvolvimento. */
const SERVER_ENV_KEYS = [
  'DATABASE_URL',
  'DATABASE_URL_DIRECT',
  'SESSION_SECRET',
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'LOG_LEVEL',
] as const

/**
 * Carrega as variáveis do servidor no `process.env`.
 *
 * `loadEnv` já dá prioridade ao `process.env` (o que estiver definido no ambiente
 * vence o arquivo), então basta preencher o que ainda não existe.
 */
function loadServerEnv(mode: string): void {
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of SERVER_ENV_KEYS) {
    const value = env[key]
    if (value !== undefined && value !== '' && process.env[key] === undefined) {
      process.env[key] = value
    }
  }
}

/** Plugin que publica a API em `/api` durante o desenvolvimento. */
export function apiDevPlugin(mode: string): Plugin {
  return {
    name: 'militancia:api-dev',
    apply: 'serve',
    configureServer(server) {
      loadServerEnv(mode)
      const handle = createApiHandler()

      server.middlewares.use((req, res, next) => {
        const url = req.url ?? ''
        if (!url.startsWith(`${API_PREFIX}/`) && url !== API_PREFIX) {
          next()
          return
        }

        void (async () => {
          try {
            const request = await toWebRequest(req)
            const response = await handle(request)
            await sendWebResponse(res, response)
          } catch (error) {
            next(error as Error)
          }
        })()
      })
    },
  }
}
