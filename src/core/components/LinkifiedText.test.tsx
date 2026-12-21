import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { LinkifiedText } from './LinkifiedText'

function renderComRouter(ui: React.ReactNode, rotaDestino?: { path: string; sonda: string }) {
  return render(
    <MemoryRouter initialEntries={['/feed']}>
      <Routes>
        <Route path="*" element={ui} />
        {rotaDestino ? <Route path={rotaDestino.path} element={<div>{rotaDestino.sonda}</div>} /> : null}
      </Routes>
    </MemoryRouter>,
  )
}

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
    renderComRouter(<LinkifiedText texto="Veja https://exemplo.com/a hoje!" />)
    const link = screen.getByRole('link', { name: 'https://exemplo.com/a' })
    expect(link).toHaveAttribute('href', 'https://exemplo.com/a')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'))
    expect(screen.getByText(/Veja/)).toBeInTheDocument()
    expect(screen.getByText(/hoje!/)).toBeInTheDocument()
  })

  it('não abre janela no clique: mostra o aviso de saída com o endereço', async () => {
    const user = userEvent.setup()
    renderComRouter(<LinkifiedText texto="https://exemplo.com/campanha" />)

    await user.click(screen.getByRole('link'))

    expect(openMock).not.toHaveBeenCalled()
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Sair do app para abrir este link?')).toBeInTheDocument()
    expect(within(dialog).getByText('https://exemplo.com/campanha')).toBeInTheDocument()
  })

  it('confirmando o aviso abre em nova aba com noopener/noreferrer', async () => {
    const user = userEvent.setup()
    renderComRouter(<LinkifiedText texto="https://exemplo.com/campanha" />)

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
    renderComRouter(<LinkifiedText texto="https://exemplo.com/campanha" />)

    await user.click(screen.getByRole('link'))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ficar no app' }))

    expect(openMock).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  describe('links internos (mesma origem)', () => {
    it('URL do próprio site navega no app, sem aviso e sem nova aba', async () => {
      const user = userEvent.setup()
      const href = `${window.location.origin}/eventos/pub-abc123/publico`
      renderComRouter(<LinkifiedText texto={`Participe! ${href}`} />, {
        path: '/eventos/pub-abc123/publico',
        sonda: 'PAGINA INTERNA',
      })

      const link = screen.getByRole('link', { name: href })
      // Interno: sem target=_blank (navega na mesma aba).
      expect(link).not.toHaveAttribute('target')
      expect(link).not.toHaveAttribute('rel')

      await user.click(link)

      expect(openMock).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByText('PAGINA INTERNA')).toBeInTheDocument()
    })

    it('URL absoluta da mesma origem com caminho e consulta também é interna', async () => {
      const user = userEvent.setup()
      const href = `${window.location.origin}/eventos?cidade=Irec%C3%AA`
      renderComRouter(<LinkifiedText texto={`Agenda: ${href}`} />, {
        path: '/eventos',
        sonda: 'EVENTOS INTERNO',
      })

      await user.click(screen.getByRole('link', { name: href }))

      expect(openMock).not.toHaveBeenCalled()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByText('EVENTOS INTERNO')).toBeInTheDocument()
    })

    it('homônimo de domínio (mesma origem falsificada) continua externo', async () => {
      const user = userEvent.setup()
      renderComRouter(
        <LinkifiedText texto="https://militancia.lulafreire.com.br.evil.com/golpe" />,
      )

      await user.click(screen.getByRole('link'))

      // Origem diferente → segue o fluxo de link externo (aviso + nova aba).
      const dialog = screen.getByRole('dialog')
      expect(
        within(dialog).getByText('https://militancia.lulafreire.com.br.evil.com/golpe'),
      ).toBeInTheDocument()
    })
  })

  it('esquemas perigosos não viram link nem abrem o aviso', async () => {
    const user = userEvent.setup()
    renderComRouter(<LinkifiedText texto="clique javascript:alert(1)" />)

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    // O texto perigoso permanece literal (único nó de texto).
    const texto = screen.getByText('clique javascript:alert(1)')
    await user.click(texto)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(openMock).not.toHaveBeenCalled()
  })

  it('preserva quebras de linha e o texto original no DOM', () => {
    const { container } = renderComRouter(
      <LinkifiedText texto={'um\ndois\nhttps://a.org'} sx={{ whiteSpace: 'pre-wrap' }} />,
    )
    const paragrafo = container.querySelector('p')
    expect(paragrafo?.textContent).toBe('um\ndois\nhttps://a.org')
    expect(screen.getByRole('link', { name: 'https://a.org' })).toBeInTheDocument()
  })

  it('herda as propriedades de tipografia (variante usada nos comentários/chat)', () => {
    renderComRouter(<LinkifiedText texto="sem links" variant="body2" />)
    expect(screen.getByText('sem links').tagName).toBe('P')
  })

  it('URLs longas quebram dentro do quadro (overflow-wrap: anywhere, herdado pelos <a>)', () => {
    const urlLonga =
      'https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id=DQSIkWdsW0yxEjajBLZtrQAAAAAAAAAAAAZ__qBo2NBUQlJCR1daWU5UQTkwVkRBS1BCSEIwT0JTVS4u&origin=QRCode'
    const { container } = renderComRouter(
      <LinkifiedText texto={`Responda: ${urlLonga}`} sx={{ whiteSpace: 'pre-wrap' }} />,
    )

    const paragrafo = container.querySelector('p')
    expect(paragrafo).toHaveStyle('overflow-wrap: anywhere')
    // A regra é herdada pelo link (URLs longas quebram como texto comum).
    const link = within(paragrafo!).getByRole('link')
    expect(link).toHaveStyle('overflow-wrap: anywhere')
  })
})
