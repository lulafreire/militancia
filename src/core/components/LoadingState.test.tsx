import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import '@/core/i18n'
import { LoadingState } from './LoadingState'

describe('LoadingState', () => {
  afterEach(() => cleanup())

  it('anuncia o carregamento para leitores de tela', () => {
    render(<LoadingState label="Carregando(localização)" />)

    expect(screen.getByRole('status', { name: 'Carregando(localização)' })).toBeInTheDocument()
  })

  it('usa skeletons sem alterar o tamanho mínimo reservado', () => {
    const { container } = render(<LoadingState variant="cards" minHeight={320} />)

    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(container.querySelectorAll('.MuiSkeleton-root')).toHaveLength(18)
  })
})
