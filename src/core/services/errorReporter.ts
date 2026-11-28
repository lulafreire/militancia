import type * as SentryBrowser from '@sentry/browser'
import { appConfig } from '@/core/config/appConfig'

/**
 * Coleta de erros de produção.
 *
 * O SDK do Sentry é carregado sob demanda (import dinâmico) para não entrar no
 * bundle inicial. Sem `VITE_SENTRY_DSN` configurado o app funciona normalmente:
 * os erros apenas são registrados no console em desenvolvimento.
 */

export interface ErrorContext {
  /** Contexto extra exibido no painel (rota, usuário, etc.). */
  [key: string]: unknown
}

export interface ErrorBreadcrumb {
  category: string
  message: string
  level?: 'debug' | 'info' | 'warning' | 'error' | 'fatal'
  data?: Record<string, unknown>
}

type SentryModule = typeof SentryBrowser

let initialized = false
let sentryModule: SentryModule | null = null
let loadingPromise: Promise<SentryModule | null> | null = null
const breadcrumbs: ErrorBreadcrumb[] = []
const MAX_BREADCRUMBS = 50

function isSentryEnabled(): boolean {
  return Boolean(appConfig.observability.sentryDsn)
}

/** Inicializa o Sentry (idempotente). Deve ser chamada uma vez no bootstrap. */
export async function initErrorReporting(): Promise<void> {
  if (initialized || !isSentryEnabled()) return
  initialized = true

  try {
    sentryModule = await import('@sentry/browser')
    sentryModule.init({
      dsn: appConfig.observability.sentryDsn,
      environment: appConfig.observability.sentryEnvironment,
      tracesSampleRate: appConfig.observability.sentryTracesSampleRate,
      // O app não usa dados pessoais nos relatórios (LGPD).
      sendDefaultPii: false,
    })
  } catch {
    // Falha ao carregar o SDK não pode derrubar a aplicação.
    sentryModule = null
  }
}

async function ensureSentry(): Promise<SentryModule | null> {
  if (sentryModule) return sentryModule
  if (!isSentryEnabled()) return null
  if (!loadingPromise) {
    loadingPromise = import('@sentry/browser')
      .then((module) => {
        sentryModule = module
        if (!initialized) {
          initialized = true
          module.init({
            dsn: appConfig.observability.sentryDsn,
            environment: appConfig.observability.sentryEnvironment,
            tracesSampleRate: appConfig.observability.sentryTracesSampleRate,
            sendDefaultPii: false,
          })
        }
        return module
      })
      .catch(() => null)
  }
  return loadingPromise
}

/** Registra uma exceção (com contexto) no painel de erros. */
export async function captureException(error: unknown, context?: ErrorContext): Promise<void> {
  const normalized = error instanceof Error ? error : new Error(String(error))

  if (import.meta.env.DEV) {
    console.error('[militancia] erro capturado', normalized, context ?? {})
  }

  const sentry = await ensureSentry()
  if (!sentry) return

  sentry.withScope((scope) => {
    if (context) scope.setContext('app', context)
    scope.setLevel('error')
    sentry.captureException(normalized)
  })
}

/** Registra uma mensagem de erro (sem exceção). */
export async function captureMessage(message: string, context?: ErrorContext): Promise<void> {
  if (import.meta.env.DEV) {
    console.error(`[militancia] ${message}`, context ?? {})
  }

  const sentry = await ensureSentry()
  if (!sentry) return

  sentry.withScope((scope) => {
    if (context) scope.setContext('app', context)
    sentry.captureMessage(message)
  })
}

/** Adiciona um breadcrumb (rastro de ações) ao relatório de erro. */
export function addBreadcrumb(breadcrumb: ErrorBreadcrumb): void {
  breadcrumbs.push(breadcrumb)
  if (breadcrumbs.length > MAX_BREADCRUMBS) breadcrumbs.shift()
  sentryModule?.addBreadcrumb(breadcrumb)
}

export function getBreadcrumbs(): ErrorBreadcrumb[] {
  return [...breadcrumbs]
}

/** Testa se o relatório de erros está configurado (usado na UI de diagnóstico). */
export function isErrorReportingEnabled(): boolean {
  return isSentryEnabled()
}
