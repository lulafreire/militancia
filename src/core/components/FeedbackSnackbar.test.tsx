import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { FeedbackSnackbar } from './FeedbackSnackbar'

describe('FeedbackSnackbar', () => {
  beforeEach(() => {
    vi.useRealTimers()
  })

  afterEach(() => {
    cleanup()
  })

  it('mostra a mensagem de feedback quando está aberto', () => {
    render(
      <FeedbackSnackbar open message="Publicação enviada!" onClose={vi.fn()} />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Publicação enviada!')
  })

  it('não exibe nada quando está fechado', () => {
    render(<FeedbackSnackbar open={false} message="Publicação enviada!" onClose={vi.fn()} />)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('executa a ação opcional do aviso', async () => {
    const user = userEvent.setup()
    const onAction = vi.fn()
    const onClose = vi.fn()

    render(
      <FeedbackSnackbar
        open
        message="Falha ao excluir"
        severity="error"
        actionLabel="Desfazer"
        onAction={onAction}
        onClose={onClose}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Desfazer' }))

    expect(onAction).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('fecha o aviso quando não há ação adicional', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()

    render(<FeedbackSnackbar open message="Publicação enviada!" onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('omite a ação quando não há rótulo ou callback', () => {
    render(<FeedbackSnackbar open message="Mensagem" actionLabel="Desfazer" onClose={vi.fn()} />)

    expect(screen.queryByRole('button', { name: 'Desfazer' })).not.toBeInTheDocument()
  })
})
