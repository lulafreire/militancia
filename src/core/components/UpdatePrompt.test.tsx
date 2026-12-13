import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { UpdatePrompt } from './UpdatePrompt'

const serviceWorkerUpdate = vi.hoisted(() => ({
  needRefresh: false,
  update: vi.fn(),
}))

vi.mock('@/core/hooks/useServiceWorkerUpdate', () => ({
  useServiceWorkerUpdate: () => serviceWorkerUpdate,
}))

describe('UpdatePrompt', () => {
  beforeEach(() => {
    serviceWorkerUpdate.needRefresh = false
    serviceWorkerUpdate.update.mockReset()
  })

  afterEach(() => {
    cleanup()
  })

  it('não renderiza quando não há nova versão disponível', () => {
    render(<UpdatePrompt />)

    expect(screen.queryByText('Nova versão disponível')).not.toBeInTheDocument()
  })

  it('convida o usuário a atualizar o app quando há nova versão', async () => {
    const user = userEvent.setup()
    serviceWorkerUpdate.needRefresh = true

    render(<UpdatePrompt />)

    expect(screen.getByRole('status')).toHaveTextContent('Nova versão disponível')
    expect(
      screen.getByText('Atualize o app para obter as últimas melhorias.'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Atualizar agora' }))

    expect(serviceWorkerUpdate.update).toHaveBeenCalledTimes(1)
  })

  it('oferece a opção "Depois" e some quando dispensado (E1)', async () => {
    const user = userEvent.setup()
    serviceWorkerUpdate.needRefresh = true

    render(<UpdatePrompt />)

    await user.click(screen.getByRole('button', { name: 'Depois' }))

    expect(screen.queryByText('Nova versão disponível')).not.toBeInTheDocument()
  })
})
