import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useAuthStore } from '@/core/stores/auth.store'
import { ForgotPasswordPage } from './ForgotPasswordPage'
import { RegisterPage } from './RegisterPage'
import { ResetPasswordPage } from './ResetPasswordPage'
import { VerifyEmailPage } from './VerifyEmailPage'

const register = vi.hoisted(() => vi.fn())
const requestPasswordReset = vi.hoisted(() => vi.fn())
const resetPassword = vi.hoisted(() => vi.fn())
const verifyEmail = vi.hoisted(() => vi.fn())

vi.mock('@/core/services/auth.service', () => ({
  register,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
}))

const session = {
  token: 'token-novo',
  member: {
    id: 'member-novo',
    name: 'Nova Militante',
    email: 'nova@militancia.org',
    role: 'militante' as const,
    city: 'Recife',
    state: 'PE',
    mapPrecision: 'district' as const,
    engagementPoints: 0,
    bio: '',
    joinedAt: '2026-11-28T12:00:00.000Z',
    onboardingCompleted: false,
  },
}

function renderPage(ui: React.ReactElement, initialEntries = ['/']) {
  return render(<MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>)
}

async function fillRegisterForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/^Nome/), 'Nova Militante')
  await user.type(screen.getByLabelText(/^E-mail/), 'nova@militancia.org')
  await user.type(screen.getByLabelText(/^Senha/), 'senha12345')
  await user.type(screen.getByLabelText(/^Confirmar senha/), 'senha12345')
}

describe('fluxos de autenticação (P1-07)', () => {
  beforeEach(() => {
    register.mockReset()
    requestPasswordReset.mockReset()
    resetPassword.mockReset()
    verifyEmail.mockReset()
    useAuthStore.getState().clear()
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  describe('RegisterPage', () => {
    it('exige o nome completo', async () => {
      const user = userEvent.setup()
      renderPage(<RegisterPage />)

      await user.click(screen.getByRole('button', { name: 'Criar conta' }))

      expect(await screen.findByText('Informe o nome completo')).toBeInTheDocument()
      expect(register).not.toHaveBeenCalled()
    })

    it('exige o aceite da política de privacidade', async () => {
      const user = userEvent.setup()
      renderPage(<RegisterPage />)

      await fillRegisterForm(user)
      await user.click(screen.getByRole('button', { name: 'Criar conta' }))

      expect(
        await screen.findByText('É necessário aceitar a política de privacidade'),
      ).toBeInTheDocument()
      expect(register).not.toHaveBeenCalled()
    })

    it('avisa quando as senhas não conferem', async () => {
      const user = userEvent.setup()
      renderPage(<RegisterPage />)

      await fillRegisterForm(user)
      await user.clear(screen.getByLabelText(/^Confirmar senha/))
      await user.type(screen.getByLabelText(/^Confirmar senha/), 'outra99999')
      await user.click(screen.getByRole('checkbox'))
      await user.click(screen.getByRole('button', { name: 'Criar conta' }))

      expect(await screen.findByText('As senhas não conferem')).toBeInTheDocument()
      expect(register).not.toHaveBeenCalled()
    })

    it('cria a conta, guarda a sessão e orienta a confirmação por e-mail', async () => {
      const user = userEvent.setup()
      register.mockResolvedValue(session)
      renderPage(<RegisterPage />)

      await fillRegisterForm(user)
      await user.click(screen.getByRole('checkbox'))
      await user.click(screen.getByRole('button', { name: 'Criar conta' }))

      expect(
        await screen.findByText(/Enviamos um e-mail de confirmação para nova@militancia.org/),
      ).toBeInTheDocument()
      expect(register).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Nova Militante',
          email: 'nova@militancia.org',
          password: 'senha12345',
          consent: true,
        }),
      )
      expect(useAuthStore.getState().token).toBe('token-novo')
      expect(useAuthStore.getState().isAuthenticated).toBe(true)
    })

    it('mostra o erro devolvido pelo backend', async () => {
      const user = userEvent.setup()
      register.mockRejectedValue(new Error('E-mail já cadastrado'))
      renderPage(<RegisterPage />)

      await fillRegisterForm(user)
      await user.click(screen.getByRole('checkbox'))
      await user.click(screen.getByRole('button', { name: 'Criar conta' }))

      expect(await screen.findByText('E-mail já cadastrado')).toBeInTheDocument()
      expect(useAuthStore.getState().token).toBeNull()
    })
  })

  describe('ForgotPasswordPage', () => {
    it('valida o e-mail antes de enviar', async () => {
      const user = userEvent.setup()
      renderPage(<ForgotPasswordPage />)

      await user.type(screen.getByLabelText(/^E-mail/), 'invalido')
      await user.click(screen.getByRole('button', { name: 'Esqueci minha senha' }))

      expect(await screen.findByText('Informe um e-mail válido')).toBeInTheDocument()
      expect(requestPasswordReset).not.toHaveBeenCalled()
    })

    it('envia a solicitação e confirma de forma neutra', async () => {
      const user = userEvent.setup()
      requestPasswordReset.mockResolvedValue(undefined)
      renderPage(<ForgotPasswordPage />)

      await user.type(screen.getByLabelText(/^E-mail/), 'ana.souza@militancia.org')
      await user.click(screen.getByRole('button', { name: 'Esqueci minha senha' }))

      expect(
        await screen.findByText(
          'Se houver uma conta com este e-mail, enviamos um link de recuperação de uso único.',
        ),
      ).toBeInTheDocument()
      expect(requestPasswordReset).toHaveBeenCalledWith('ana.souza@militancia.org')
    })

    it('mostra o erro quando a solicitação falha', async () => {
      const user = userEvent.setup()
      requestPasswordReset.mockRejectedValue(new Error('Falha temporária'))
      renderPage(<ForgotPasswordPage />)

      await user.type(screen.getByLabelText(/^E-mail/), 'ana.souza@militancia.org')
      await user.click(screen.getByRole('button', { name: 'Esqueci minha senha' }))

      expect(await screen.findByText('Falha temporária')).toBeInTheDocument()
    })
  })

  describe('ResetPasswordPage', () => {
    it('recusa token ausente', async () => {
      const user = userEvent.setup()
      renderPage(<ResetPasswordPage />, ['/redefinir-senha'])

      await user.type(screen.getByLabelText(/^Nova senha/), 'senha12345')
      await user.type(screen.getByLabelText(/^Confirmar senha/), 'senha12345')
      await user.click(screen.getByRole('button', { name: 'Redefinir senha' }))

      expect(await screen.findByText('Token inválido')).toBeInTheDocument()
      expect(resetPassword).not.toHaveBeenCalled()
    })

    it('recusa senhas diferentes', async () => {
      const user = userEvent.setup()
      renderPage(<ResetPasswordPage />, ['/redefinir-senha?token=token-valido-123'])

      await user.type(screen.getByLabelText(/^Nova senha/), 'senha12345')
      await user.type(screen.getByLabelText(/^Confirmar senha/), 'outra99999')
      await user.click(screen.getByRole('button', { name: 'Redefinir senha' }))

      expect(await screen.findByText('As senhas não conferem')).toBeInTheDocument()
      expect(resetPassword).not.toHaveBeenCalled()
    })

    it('redefine a senha com o token da URL', async () => {
      const user = userEvent.setup()
      resetPassword.mockResolvedValue(undefined)
      renderPage(<ResetPasswordPage />, ['/redefinir-senha?token=token-valido-123'])

      await user.type(screen.getByLabelText(/^Nova senha/), 'senha12345')
      await user.type(screen.getByLabelText(/^Confirmar senha/), 'senha12345')
      await user.click(screen.getByRole('button', { name: 'Redefinir senha' }))

      expect(
        await screen.findByText('Senha alterada. Você já pode entrar com a nova senha.'),
      ).toBeInTheDocument()
      expect(resetPassword).toHaveBeenCalledWith('token-valido-123', 'senha12345')
    })

    it('mostra o erro quando o link é inválido', async () => {
      const user = userEvent.setup()
      resetPassword.mockRejectedValue(new Error('Link expirado'))
      renderPage(<ResetPasswordPage />, ['/redefinir-senha?token=token-valido-123'])

      await user.type(screen.getByLabelText(/^Nova senha/), 'senha12345')
      await user.type(screen.getByLabelText(/^Confirmar senha/), 'senha12345')
      await user.click(screen.getByRole('button', { name: 'Redefinir senha' }))

      expect(
        await screen.findByText(
          'Link inválido ou expirado. Solicite um novo link de recuperação.',
        ),
      ).toBeInTheDocument()
    })
  })

  describe('VerifyEmailPage', () => {
    it('confirma o e-mail quando o token é válido', async () => {
      verifyEmail.mockResolvedValue(undefined)
      renderPage(<VerifyEmailPage />, ['/verificar-email?token=token-valido-123'])

      expect(
        await screen.findByText('E-mail confirmado! Sua conta está ativa.'),
      ).toBeInTheDocument()
      expect(verifyEmail).toHaveBeenCalledWith('token-valido-123')
    })

    it('avisa quando o token não é informado', async () => {
      renderPage(<VerifyEmailPage />, ['/verificar-email'])

      expect(
        await screen.findByText(
          'Link inválido ou expirado. Solicite um novo link de recuperação.',
        ),
      ).toBeInTheDocument()
      expect(verifyEmail).not.toHaveBeenCalled()
    })

    it('mostra o erro quando a confirmação falha', async () => {
      verifyEmail.mockRejectedValue(new Error('Token expirado'))
      renderPage(<VerifyEmailPage />, ['/verificar-email?token=token-valido-123'])

      await waitFor(() =>
        expect(
          screen.getByText('Link inválido ou expirado. Solicite um novo link de recuperação.'),
        ).toBeInTheDocument(),
      )
    })
  })
})
