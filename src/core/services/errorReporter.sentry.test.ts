import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as ErrorReporterModule from './errorReporter'

interface SentryScope {
  setContext: ReturnType<typeof vi.fn>
  setLevel: ReturnType<typeof vi.fn>
}

const sentryMock = vi.hoisted(() => ({
  init: vi.fn(),
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  addBreadcrumb: vi.fn(),
  withScope: vi.fn(),
  scope: {
    setContext: vi.fn(),
    setLevel: vi.fn(),
  } satisfies SentryScope,
}))

const configMock = vi.hoisted(() => ({
  sentryDsn: 'https://chave@o0.ingest.sentry.io/1',
  sentryEnvironment: 'teste',
  sentryTracesSampleRate: 0.25,
}))

vi.mock('@sentry/browser', () => ({
  init: sentryMock.init,
  captureException: sentryMock.captureException,
  captureMessage: sentryMock.captureMessage,
  addBreadcrumb: sentryMock.addBreadcrumb,
  withScope: sentryMock.withScope,
}))

vi.mock('@/core/config/appConfig', () => ({
  appConfig: {
    observability: {
      get sentryDsn() {
        return configMock.sentryDsn
      },
      get sentryEnvironment() {
        return configMock.sentryEnvironment
      },
      get sentryTracesSampleRate() {
        return configMock.sentryTracesSampleRate
      },
    },
  },
}))

let reporter: typeof ErrorReporterModule

describe('errorReporter com Sentry configurado', () => {
  beforeEach(async () => {
    vi.resetModules()
    configMock.sentryDsn = 'https://chave@o0.ingest.sentry.io/1'
    sentryMock.init.mockReset()
    sentryMock.captureException.mockReset()
    sentryMock.captureMessage.mockReset()
    sentryMock.addBreadcrumb.mockReset()
    sentryMock.withScope.mockReset()
    sentryMock.scope.setContext.mockReset()
    sentryMock.scope.setLevel.mockReset()
    sentryMock.withScope.mockImplementation((callback: (scope: SentryScope) => void) =>
      callback(sentryMock.scope),
    )
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    reporter = await import('./errorReporter')
  })

  it('inicializa o Sentry com o DSN e sem dados pessoais', async () => {
    await reporter.initErrorReporting()

    expect(sentryMock.init).toHaveBeenCalledTimes(1)
    expect(sentryMock.init).toHaveBeenCalledWith({
      dsn: 'https://chave@o0.ingest.sentry.io/1',
      environment: 'teste',
      tracesSampleRate: 0.25,
      sendDefaultPii: false,
    })
  })

  it('não inicializa o Sentry mais de uma vez', async () => {
    await reporter.initErrorReporting()
    await reporter.initErrorReporting()

    expect(sentryMock.init).toHaveBeenCalledTimes(1)
  })

  it('envia a exceção com o contexto da aplicação', async () => {
    const error = new Error('falha simulada')

    await reporter.captureException(error, { rota: '/feed' })

    expect(sentryMock.scope.setContext).toHaveBeenCalledWith('app', { rota: '/feed' })
    expect(sentryMock.scope.setLevel).toHaveBeenCalledWith('error')
    expect(sentryMock.captureException).toHaveBeenCalledWith(error)
  })

  it('envia a exceção sem contexto quando não há informações extras', async () => {
    const error = new Error('falha sem contexto')

    await reporter.captureException(error)

    expect(sentryMock.scope.setContext).not.toHaveBeenCalled()
    expect(sentryMock.captureException).toHaveBeenCalledWith(error)
  })

  it('envia mensagens de erro para o painel', async () => {
    await reporter.captureMessage('mensagem de teste', { origem: 'teste' })

    expect(sentryMock.scope.setContext).toHaveBeenCalledWith('app', { origem: 'teste' })
    expect(sentryMock.captureMessage).toHaveBeenCalledWith('mensagem de teste')
  })

  it('encaminha os breadcrumbs para o Sentry', async () => {
    await reporter.initErrorReporting()

    reporter.addBreadcrumb({ category: 'pwa', message: 'app pronto para uso offline' })

    expect(sentryMock.addBreadcrumb).toHaveBeenCalledWith({
      category: 'pwa',
      message: 'app pronto para uso offline',
    })
  })

  it('não quebra a aplicação quando o Sentry falha ao inicializar', async () => {
    sentryMock.init.mockImplementation(() => {
      throw new Error('falha ao inicializar')
    })

    await expect(reporter.initErrorReporting()).resolves.toBeUndefined()
    expect(sentryMock.init).toHaveBeenCalledTimes(1)
  })

  it('ignora a falha ao carregar o SDK do Sentry', async () => {
    vi.doMock('@sentry/browser', () => {
      throw new Error('SDK indisponível')
    })
    vi.resetModules()
    const freshReporter = await import('./errorReporter')

    await expect(freshReporter.initErrorReporting()).resolves.toBeUndefined()
    expect(sentryMock.init).not.toHaveBeenCalled()

    vi.doUnmock('@sentry/browser')
    vi.resetModules()
  })

  it('não envia nada para o painel quando não há DSN configurado', async () => {
    configMock.sentryDsn = ''
    vi.resetModules()
    const freshReporter = await import('./errorReporter')

    await freshReporter.initErrorReporting()
    await freshReporter.captureException(new Error('falha local'))
    await freshReporter.captureMessage('mensagem local')

    expect(freshReporter.isErrorReportingEnabled()).toBe(false)
    expect(sentryMock.init).not.toHaveBeenCalled()
    expect(sentryMock.captureException).not.toHaveBeenCalled()
    expect(sentryMock.captureMessage).not.toHaveBeenCalled()
  })
})
