import { beforeEach, describe, expect, it, vi } from 'vitest'
import { appConfig } from '@/core/config/appConfig'
import type * as ErrorReporterModule from './errorReporter'

let reporter: typeof ErrorReporterModule

describe('errorReporter.service', () => {
  beforeEach(async () => {
    vi.resetModules()
    reporter = await import('./errorReporter')
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('registra a exceção no console em desenvolvimento', async () => {
    await reporter.captureException(new Error('falha simulada'), { rota: '/feed' })

    expect(console.error).toHaveBeenCalled()
  })

  it('normaliza valores que não são Error', async () => {
    await reporter.captureException('texto de erro')

    expect(console.error).toHaveBeenCalled()
  })

  it('não envia para o painel quando não há DSN configurado', () => {
    expect(reporter.isErrorReportingEnabled()).toBe(Boolean(appConfig.observability.sentryDsn))
  })

  it('registra mensagens no console', async () => {
    await reporter.captureMessage('mensagem de teste', { origem: 'teste' })

    expect(console.error).toHaveBeenCalled()
  })

  it('limita os breadcrumbs guardados', () => {
    for (let index = 0; index < 60; index += 1) {
      reporter.addBreadcrumb({ category: 'teste', message: `evento ${index}` })
    }

    const breadcrumbs = reporter.getBreadcrumbs()
    expect(breadcrumbs).toHaveLength(50)
    // Os mais antigos são descartados; o último é o mais recente.
    expect(breadcrumbs[0].message).toBe('evento 10')
    expect(breadcrumbs[49].message).toBe('evento 59')
  })

  it('devolve uma cópia da lista de breadcrumbs', () => {
    reporter.addBreadcrumb({ category: 'teste', message: 'único' })
    const breadcrumbs = reporter.getBreadcrumbs()
    breadcrumbs.pop()

    expect(reporter.getBreadcrumbs()).toHaveLength(1)
  })
})
