import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import { LoginPage } from './LoginPage'

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/feed" element={<div>FEED OK</div>} />
        <Route path="/onboarding" element={<div>ONBOARDING OK</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('LoginPage', () => {
  beforeEach(() => {
    useAuthStore.setState({
      token: null,
      member: null,
      isAuthenticated: false,
      sessionExpired: false,
      isValidating: false,
    })
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    useAuthStore.setState({
      token: null,
      member: null,
      isAuthenticated: false,
      sessionExpired: false,
      isValidating: false,
    })
  })

  it('renderiza o formulário de login', () => {
    renderLogin()
    expect(screen.getByLabelText(/E-mail/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Senha/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument()
  })

  it('exibe a versão da aplicação em vez do indicador de ambiente', () => {
    renderLogin()

    // O diagnóstico "ambiente: (mock|API real)" foi removido da interface.
    expect(screen.queryByText(/ambiente:/)).not.toBeInTheDocument()
    expect(screen.getByText(/^v\d+\.\d+\.\d+/)).toBeInTheDocument()
  })

  it('preenche as credenciais demo e entra na rede', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.click(screen.getByText('Ana (coordenador)'))
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('FEED OK')).toBeInTheDocument()
    expect(useAuthStore.getState().isAuthenticated).toBe(true)
    expect(useAuthStore.getState().member?.name).toBe('Ana Souza')
  })

  it('mostra erro para e-mail inválido', async () => {
    const user = userEvent.setup()
    renderLogin()

    await user.type(screen.getByLabelText(/E-mail/), 'invalido')
    await user.type(screen.getByLabelText(/Senha/), '123456')
    await user.click(screen.getByRole('button', { name: 'Entrar' }))

    expect(await screen.findByText('Informe um e-mail válido')).toBeInTheDocument()
  })
})
