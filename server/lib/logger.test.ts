// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLogger } from './logger.js'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('createLogger', () => {
  it('escreve texto legível fora da produção', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    createLogger({ NODE_ENV: 'development', LOG_LEVEL: 'info' }).info('evento', { path: '/x' })
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0]?.[0]).toContain('[INFO] evento')
    expect(spy.mock.calls[0]?.[0]).toContain('{"path":"/x"}')
  })

  it('escreve JSON na produção', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    createLogger({ NODE_ENV: 'production', LOG_LEVEL: 'info' }).info('evento')
    const payload = JSON.parse(spy.mock.calls[0]?.[0] as string) as {
      level: string
      message: string
      time: string
    }
    expect(payload.level).toBe('info')
    expect(payload.message).toBe('evento')
    expect(typeof payload.time).toBe('string')
  })

  it('descarta eventos abaixo do nível configurado', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    const logger = createLogger({ NODE_ENV: 'development', LOG_LEVEL: 'error' })
    logger.debug('depurar')
    logger.info('informar')
    logger.warn('avisar')
    expect(spy).not.toHaveBeenCalled()
    logger.error('falhar')
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
