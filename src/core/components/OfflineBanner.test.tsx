import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { OfflineBanner } from './OfflineBanner'

const onlineStatus = vi.hoisted(() => ({ value: true }))

vi.mock('@/core/hooks/useOnlineStatus', () => ({
  useOnlineStatus: () => onlineStatus.value,
}))

describe('OfflineBanner', () => {
  beforeEach(() => {
    onlineStatus.value = true
  })

  afterEach(() => {
    cleanup()
  })

  it('avisa o usuário quando a conexão cai', () => {
    onlineStatus.value = false

    render(
      <MemoryRouter>
        <OfflineBanner />
      </MemoryRouter>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Você está offline')
    expect(
      screen.getByText(/Algumas funcionalidades estão indisponíveis/),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver mais' })).toHaveAttribute('href', '/offline')
  })

  it('não mostra nada quando o usuário está online', () => {
    render(
      <MemoryRouter>
        <OfflineBanner />
      </MemoryRouter>,
    )

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
