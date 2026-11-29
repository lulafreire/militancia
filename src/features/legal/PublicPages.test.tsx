import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import '@/core/i18n'
import { NotFoundPage } from '@/features/errors/NotFoundPage'
import { PrivacyPage } from '@/features/legal/PrivacyPage'

describe('páginas públicas', () => {
  afterEach(() => {
    cleanup()
  })

  describe('NotFoundPage', () => {
    it('mostra o código 404 e o caminho de volta', () => {
      render(
        <MemoryRouter>
          <NotFoundPage />
        </MemoryRouter>,
      )

      expect(screen.getByText('404')).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'Página não encontrada' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute('href', '/feed')
    })
  })

  describe('PrivacyPage', () => {
    it('exibe as seções exigidas pela LGPD', () => {
      render(
        <MemoryRouter>
          <PrivacyPage />
        </MemoryRouter>,
      )

      expect(
        screen.getByRole('heading', { name: 'Política de privacidade', level: 1 }),
      ).toBeInTheDocument()
      expect(screen.getByText('Quem é o controlador')).toBeInTheDocument()
      expect(screen.getByText('Quais dados coletamos')).toBeInTheDocument()
      expect(screen.getByText('Para que usamos')).toBeInTheDocument()
      expect(screen.getByText('Seus direitos')).toBeInTheDocument()
      expect(screen.getByText('Contato')).toBeInTheDocument()
    })

    it('interpola o nome do partido e o e-mail de contato', () => {
      render(
        <MemoryRouter>
          <PrivacyPage />
        </MemoryRouter>,
      )

      expect(
        screen.getByText(/Partido da Militância Popular é responsável pelos dados pessoais/),
      ).toBeInTheDocument()
      expect(
        screen.getByText('Dúvidas sobre privacidade: contato@militancia.lulafreire.com.br'),
      ).toBeInTheDocument()
    })

    it('oferece o retorno para o login', () => {
      render(
        <MemoryRouter>
          <PrivacyPage />
        </MemoryRouter>,
      )

      expect(screen.getByRole('link', { name: 'Voltar' })).toHaveAttribute('href', '/login')
    })
  })
})
