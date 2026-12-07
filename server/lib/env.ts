import { z } from 'zod'

/**
 * Variáveis de ambiente do servidor.
 *
 * São lidas sob demanda (e não no import) para que os testes possam importar os módulos da
 * API sem precisar de configuração. As variáveis `VITE_*` do front **não** valem aqui: a API
 * nunca deve receber segredos do bundle do navegador.
 */

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  /** Conexão Postgres (Neon). Use o endpoint com pooling para funções serverless. */
  DATABASE_URL: z.string().min(1).optional(),
  /** Chave da API do Resend (envio de e-mail transacional). */
  RESEND_API_KEY: z.string().min(1).optional(),
  /** Segredo de assinatura de sessão/refresh. Obrigatório em produção. */
  SESSION_SECRET: z.string().min(32).optional(),
  /** Domínio do remetente dos e-mails transacionais. */
  EMAIL_FROM: z.string().min(3).optional(),
  /**
   * Par de chaves VAPID do Web Push (sprint C3). Ambas opcionais: sem o par,
   * o envio de push fica desligado (a API sobe normalmente e apenas registra
   * que a notificação não foi enviada). Geradas com `npx web-push generate-vapid-keys`.
   */
  VAPID_PUBLIC_KEY: z.string().min(1).optional(),
  VAPID_PRIVATE_KEY: z.string().min(1).optional(),
  /** Contato enviado ao push service (política: `mailto:` ou URL). */
  VAPID_SUBJECT: z.string().min(3).optional(),
  /**
   * Endpoint do provedor de geocodificação do proxy (C6/P2-06). O padrão é o
   * Nominatim; pode apontar para um mirror/self-hosted compatível (mesma API).
   */
  GEOCODE_PROVIDER_URL: z.string().url().optional(),
  /** URL pública do app (links em e-mails transacionais). Opcional. */
  APP_PUBLIC_URL: z.string().url().optional(),
})

export type ApiEnv = z.infer<typeof EnvSchema>

/** Resultado da leitura do ambiente: valores válidos ou o primeiro erro encontrado. */
export type EnvResult = { ok: true; env: ApiEnv } | { ok: false; issues: string[] }

function formatIssues(error: z.ZodError): string[] {
  return error.issues.map((issue) => {
    const path = issue.path.join('.') || '(raiz)'
    return `${path}: ${issue.message}`
  })
}

/**
 * Lê e valida as variáveis de ambiente.
 *
 * Em produção, `DATABASE_URL` e `SESSION_SECRET` são obrigatórios: sem eles a API subiria
 * "funcionando" e falharia na primeira requisição real.
 */
export function parseEnv(source: NodeJS.ProcessEnv = process.env): EnvResult {
  const parsed = EnvSchema.safeParse(source)
  if (!parsed.success) {
    return { ok: false, issues: formatIssues(parsed.error) }
  }

  const env = parsed.data
  const missing: string[] = []
  if (env.NODE_ENV === 'production') {
    if (!env.DATABASE_URL) missing.push('DATABASE_URL')
    if (!env.SESSION_SECRET) missing.push('SESSION_SECRET')
  }
  if (missing.length > 0) {
    return {
      ok: false,
      issues: missing.map((name) => `${name}: obrigatória em produção`),
    }
  }

  return { ok: true, env }
}

/** Lê o ambiente e devolve os valores, assumindo que a validação passou. */
export function getEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  const result = parseEnv(source)
  if (!result.ok) {
    throw new Error(`Configuração inválida da API:\n- ${result.issues.join('\n- ')}`)
  }
  return result.env
}
