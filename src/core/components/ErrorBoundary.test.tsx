import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { ErrorBoundary } from './ErrorBoundary'

const captureException = vi.hoisted(() => vi.fn())

vi.mock('@/core/services/errorReporter', () => ({ captureException }))

function Boom(): never {
  throw new Error('falha de renderização')
}

describe('ErrorBoundary', () => {
  beforeEach(() => {
    captureException.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('renderiza os filhos quando não há erro', () => {
    render(
      <ErrorBoundary>
        <p>Conteúdo saudável</p>
      </ErrorBoundary>,
    )

    expect(screen.getByText('Conteúdo saudável')).toBeInTheDocument()
    expect(screen.queryByText('Algo quebrou aqui')).not.toBeInTheDocument()
  })

  it('captura o erro de renderização e exibe a mensagem amigável', () => {
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )

    expect(screen.getByRole('heading', { name: 'Algo quebrou aqui' })).toBeInTheDocument()
    expect(
      screen.getByText('Recarregue a página para continuar. O erro foi registrado.'),
    ).toBeInTheDocument()
    expect(captureException).toHaveBeenCalledTimes(1)

    const [error, context] = captureException.mock.calls[0]
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('falha de renderização')
    expect(context).toEqual(
      expect.objectContaining({ route: window.location.pathname, componentStack: expect.any(String) }),
    )
  })

  it('recarrega a página quando o usuário pede para recarregar', async () => {
    const user = userEvent.setup()
    const reload = vi.fn()
    const originalLocation = window.location

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: {
        href: originalLocation.href,
        pathname: originalLocation.pathname,
        reload,
      },
    })

    try {
      render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      )

      await user.click(screen.getByRole('button', { name: 'Recarregar' }))

      expect(reload).toHaveBeenCalledTimes(1)
    } finally {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      })
    }
  })
})
