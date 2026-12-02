import { createApiHandler } from '../server/app.js'

/**
 * Entry point da API na Vercel.
 *
 * Toda a API roda em **uma única função serverless**: o plano Hobby da Vercel limita a 12
 * funções por deploy e o contrato OpenAPI tem 41 caminhos. O roteamento por método e
 * caminho fica em `server/app.ts` e as rotas em `server/routes/`.
 *
 * Os módulos compartilhados ficam **fora** de `api/`, conforme a documentação da Vercel
 * ("Keep shared utilities and route modules outside `api/`").
 *
 * Ver `docs/adr/0004-api-no-mesmo-dominio.md`.
 */
const handle = createApiHandler()

export default {
  async fetch(request: Request): Promise<Response> {
    return handle(request)
  },
}
