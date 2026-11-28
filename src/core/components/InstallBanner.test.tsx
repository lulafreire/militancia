import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { InstallBanner } from './InstallBanner'

const installPrompt = vi.hoisted(() => ({
  canInstall: false,
  promptInstall: vi.fn(async () => 'accepted' as const),
  dismiss: vi.fn(),
}))

vi.mock('@/core/hooks/useInstallPrompt', () => ({
  useInstallPrompt: () => installPrompt,
}))

describe('InstallBanner', () => {
  beforeEach(() => {
    installPrompt.canInstall = false
    installPrompt.promptInstall.mockClear()
    installPrompt.dismiss.mockClear()
  })

  afterEach(() => {
    cleanup()
  })

  it('não renderiza quando o navegador não permite instalar o app', () => {
    render(<InstallBanner />)

    expect(screen.queryByText('Instale o Militância Conectada')).not.toBeInTheDocument()
  })

  it('exibe o banner e abre o prompt de instalação', async () => {
    const user = userEvent.setup()
    installPrompt.canInstall = true

    render(<InstallBanner />)

    expect(screen.getByText('Instale o Militância Conectada')).toBeInTheDocument()
    expect(
      screen.getByText('Acesso rápido a eventos e ao mapa, mesmo com conexão instável.'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Instalar' }))

    expect(installPrompt.promptInstall).toHaveBeenCalledTimes(1)
  })

  it('permite dispensar o banner de instalação', async () => {
    const user = userEvent.setup()
    installPrompt.canInstall = true

    render(<InstallBanner />)

    await user.click(screen.getByRole('button', { name: 'Agora não' }))

    expect(installPrompt.dismiss).toHaveBeenCalledTimes(1)
  })
})
