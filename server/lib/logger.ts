import type { ApiEnv } from './env.js'

/**
 * Log estruturado da API.
 *
 * Uma linha JSON por evento facilita a leitura nos logs da Vercel e a correlação com o
 * `requestId` enviado pelo front.
 */

type Level = 'debug' | 'info' | 'warn' | 'error'

const LEVEL_ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }

export interface LogContext {
  requestId?: string
  method?: string
  path?: string
  status?: number
  durationMs?: number
  [key: string]: unknown
}

export interface Logger {
  debug(message: string, context?: LogContext): void
  info(message: string, context?: LogContext): void
  warn(message: string, context?: LogContext): void
  error(message: string, context?: LogContext): void
}

function currentLevel(): Level {
  const raw = (process.env.LOG_LEVEL ?? 'info').toLowerCase()
  return raw in LEVEL_ORDER ? (raw as Level) : 'info'
}

/**
 * Cria um logger.
 *
 * Em produção, escreve JSON (uma linha por evento). Fora da produção, escreve texto legível,
 * para facilitar o desenvolvimento local.
 */
export function createLogger(env: Partial<ApiEnv> = {}): Logger {
  const threshold = LEVEL_ORDER[(env.LOG_LEVEL ?? currentLevel()) as Level] ?? LEVEL_ORDER.info
  const structured = (env.NODE_ENV ?? process.env.NODE_ENV) === 'production'

  const emit = (level: Level, message: string, context?: LogContext): void => {
    if (LEVEL_ORDER[level] < threshold) return
    const payload = { level, message, time: new Date().toISOString(), ...context }
    if (structured) {
      console.log(JSON.stringify(payload))
      return
    }
    const extra = context && Object.keys(context).length > 0 ? ` ${JSON.stringify(context)}` : ''
    console.log(`[${level.toUpperCase()}] ${message}${extra}`)
  }

  return {
    debug: (message, context) => emit('debug', message, context),
    info: (message, context) => emit('info', message, context),
    warn: (message, context) => emit('warn', message, context),
    error: (message, context) => emit('error', message, context),
  }
}

/** Logger padrão do processo (usa `LOG_LEVEL`/`NODE_ENV` do ambiente). */
export const logger: Logger = createLogger()
