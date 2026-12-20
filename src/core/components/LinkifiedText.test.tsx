import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { LinkifiedText } from './LinkifiedText'

describe('LinkifiedText', () => {
  const openMock = vi.fn()

  beforeEach(() => {
    openMock.mockReset()
    vi.stubGlobal('open', openMock)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('transforma URL em link acessível sem alterar o texto ao redor', () => {
    render(<LinkifiedText texto="Veja https://exemplo.com/a hoje!" />)
    const link = screen.getByRole('link', { name: 'https://exemplo.com/a' })
    expect(link).toHaveAttribute('href', 'https://exemplo.com/a')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(screen.getByText(/Veja/)).toBeInTheDocument()
    expect(screen.getByText(/hoje!/)).toBeInTheDocument()
  })

  it('não abre janela no clique: mostra o aviso de saída com o endereço', async () => {
    const user = userEvent.setup()
    render(<LinkifiedText texto="https://exemplo.com/campanha" />)

    await user.click(screen.getByRole('link'))

    expect(openMock).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Sair do app para abrir este link?')).toBeInTheDocument()
    expect(within(dialog).getByText('https://exemplo.com/campanha')).toBeInTheDocument()
  })

  it('confirmando o aviso abre em nova aba com noopener/noreferrer', async () => {
    const user = userEvent.setup()
    render(<LinkifiedText texto="https://exemplo.com/campanha" />)

    await user.click(screen.getByRole('link'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Abrir link externo' }))

    expect(openMock).toHaveBeenCalledTimes(1)
    expect(openMock).toHaveBeenCalledWith(
      'https://exemplo.com/campanha',
      '_blank',
      'noopener,noreferrer',
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('cancelando o aviso não abre nada e fecha o diálogo', async () => {
    const user = userEvent.setup()
    render(<LinkifiedText texto="https://exemplo.com/campanha" />)

    await user.click(screen.getByRole('link'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ficar no app' }))

    expect(openMock).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('esquemas perigosos não viram link nem abrem o aviso', async () => {
    const user = userEvent.setup()
    render(<LinkifiedText texto="clique javascript:alert(1)" />)

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    // O texto perigoso permanece literal (único nó de texto).
    const texto = screen.getByText('clique javascript:alert(1)')
    await user.click(texto)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(openMock).not.toHaveBeenCalled()
  })

  it('preserva quebras de linha e o texto original no DOM', () => {
    const { container } = render(
      <LinkifiedText texto={'um\ndois\nhttps://a.org'} sx={{ whiteSpace: 'pre-wrap' }} />,
    )
    const paragrafo = container.querySelector('p')
    expect(paragrafo?.textContent).toBe('um\ndois\nhttps://a.org')
    expect(screen.getByRole('link', { name: 'https://a.org' })).toBeInTheDocument()
  })

  it('herda as propriedades de tipografia (variante usada nos comentários/chat)', () => {
    render(<LinkifiedText texto="sem links" variant="body2" />)
    expect(screen.getByText('sem links').tagName).toBe('P')
  })
})
