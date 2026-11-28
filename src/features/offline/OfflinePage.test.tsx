import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { OfflinePage } from './OfflinePage'

const onlineStatus = vi.hoisted(() => ({ value: false }))

vi.mock('@/core/hooks/useOnlineStatus', () => ({
  useOnlineStatus: () => onlineStatus.value,
}))

describe('OfflinePage', () => {
  beforeEach(() => {
    onlineStatus.value = false
  })

  afterEach(() => {
    cleanup()
  })

  it('mostra o estado offline e os conteúdos disponíveis sem conexão', () => {
    render(
      <MemoryRouter>
        <OfflinePage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Você está offline' })).toBeInTheDocument()
    expect(
      screen.getByText(
        'Algumas funcionalidades estão indisponíveis. Conteúdos visitados continuam acessíveis.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Casca do app (HTML, JS e CSS)')).toBeInTheDocument()
    expect(screen.getByText('Tiles do mapa já visitados')).toBeInTheDocument()
    expect(screen.getByText('Imagens estáticas')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Feed' })).toHaveAttribute('href', '/feed')
    expect(screen.getByRole('link', { name: 'Eventos' })).toHaveAttribute('href', '/eventos')
  })

  it('permite continuar navegando quando a conexão é restabelecida', () => {
    onlineStatus.value = true

    render(
      <MemoryRouter>
        <OfflinePage />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Conexão restabelecida' })).toBeInTheDocument()
    expect(screen.getByText('Você pode continuar navegando normalmente.')).toBeInTheDocument()
  })
})
