import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import type { ContentReport } from '@/core/types/domain'
import { ModerationTab } from './ModerationTab'

const hooks = vi.hoisted(() => ({
  useContentReports: vi.fn(),
  resolveMutate: vi.fn(),
  moderateMutate: vi.fn(),
}))

vi.mock('../hooks/useAdminSummary', () => ({
  useContentReports: () => hooks.useContentReports(),
  useResolveContentReport: () => ({ mutate: hooks.resolveMutate, isPending: false }),
  useModeratePost: () => ({ mutate: hooks.moderateMutate, isPending: false }),
}))

function makeReport(overrides: Partial<ContentReport> = {}): ContentReport {
  return {
    id: 'report-1',
    targetType: 'post',
    targetId: 'post-1',
    reporterId: 'member-2',
    reason: 'spam',
    details: 'Publicação com propaganda não autorizada',
    status: 'open',
    createdAt: '2026-11-20T12:00:00.000Z',
    ...overrides,
  }
}

describe('ModerationTab', () => {
  beforeEach(() => {
    hooks.useContentReports.mockReset()
    hooks.resolveMutate.mockReset()
    hooks.moderateMutate.mockReset()
    hooks.useContentReports.mockReturnValue({ data: [makeReport()], isLoading: false })
  })

  afterEach(() => {
    cleanup()
  })

  it('mostra o estado de carregamento enquanto busca as denúncias', () => {
    hooks.useContentReports.mockReturnValue({ data: undefined, isLoading: true })

    render(<ModerationTab />)

    expect(screen.getByText('Carregando…')).toBeInTheDocument()
  })

  it('lista as denúncias em aberto com motivo e detalhes', () => {
    render(<ModerationTab />)

    expect(screen.getByText('post')).toBeInTheDocument()
    expect(screen.getByText(/Motivo: Spam ou propaganda/)).toBeInTheDocument()
    expect(screen.getByText('Publicação com propaganda não autorizada')).toBeInTheDocument()
  })

  it('informa quando não há denúncias em aberto', () => {
    hooks.useContentReports.mockReturnValue({
      data: [makeReport({ status: 'resolved' })],
      isLoading: false,
    })

    render(<ModerationTab />)

    expect(screen.getByText('Nenhuma denúncia em aberto.')).toBeInTheDocument()
  })

  it('oculta os detalhes quando a denúncia não possui descrição', () => {
    hooks.useContentReports.mockReturnValue({
      data: [makeReport({ details: undefined })],
      isLoading: false,
    })

    render(<ModerationTab />)

    expect(screen.queryByText('Publicação com propaganda não autorizada')).not.toBeInTheDocument()
  })

  it('remove a publicação denunciada', () => {
    hooks.moderateMutate.mockImplementation((_input, options: { onSuccess?: () => void }) => {
      options.onSuccess?.()
    })

    render(<ModerationTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Remover conteúdo' }))

    expect(hooks.moderateMutate).toHaveBeenCalledTimes(1)
    expect(hooks.moderateMutate.mock.calls[0][0]).toEqual({ postId: 'post-1', action: 'remove' })
    expect(screen.getByText('Salvar alterações')).toBeInTheDocument()
  })

  it('não oferece remoção de conteúdo para denúncias de comentário', () => {
    hooks.useContentReports.mockReturnValue({
      data: [makeReport({ targetType: 'comment' })],
      isLoading: false,
    })

    render(<ModerationTab />)

    expect(screen.queryByRole('button', { name: 'Remover conteúdo' })).not.toBeInTheDocument()
  })

  it('marca a denúncia como resolvida', () => {
    hooks.resolveMutate.mockImplementation((_input, options: { onSuccess?: () => void }) => {
      options.onSuccess?.()
    })

    render(<ModerationTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como resolvida' }))

    expect(hooks.resolveMutate).toHaveBeenCalledTimes(1)
    expect(hooks.resolveMutate.mock.calls[0][0]).toEqual({ reportId: 'report-1', status: 'resolved' })
    expect(screen.getByText('Salvar alterações')).toBeInTheDocument()
  })

  it('descarta a denúncia', () => {
    render(<ModerationTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Descartar denúncia' }))

    expect(hooks.resolveMutate).toHaveBeenCalledTimes(1)
    expect(hooks.resolveMutate.mock.calls[0][0]).toEqual({ reportId: 'report-1', status: 'dismissed' })
  })

  it('exibe a mensagem de erro quando a resolução falha', () => {
    hooks.resolveMutate.mockImplementation(
      (_input, options: { onError?: (error: Error) => void }) => {
        options.onError?.(new Error('Falha ao resolver a denúncia'))
      },
    )

    render(<ModerationTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como resolvida' }))

    expect(screen.getByText('Falha ao resolver a denúncia')).toBeInTheDocument()
  })

  it('usa a mensagem genérica quando o erro não é uma instância de Error', () => {
    hooks.resolveMutate.mockImplementation(
      (_input, options: { onError?: (error: unknown) => void }) => {
        options.onError?.('falha inesperada')
      },
    )

    render(<ModerationTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como resolvida' }))

    expect(screen.getByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
  })

  it('exibe a mensagem de erro quando a moderação falha', () => {
    hooks.moderateMutate.mockImplementation(
      (_input, options: { onError?: (error: Error) => void }) => {
        options.onError?.(new Error('Falha ao remover o conteúdo'))
      },
    )

    render(<ModerationTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Remover conteúdo' }))

    expect(screen.getByText('Falha ao remover o conteúdo')).toBeInTheDocument()
  })

  it('permite dispensar o aviso de retorno', () => {
    hooks.resolveMutate.mockImplementation((_input, options: { onSuccess?: () => void }) => {
      options.onSuccess?.()
    })

    render(<ModerationTab />)
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como resolvida' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(screen.queryByText('Salvar alterações')).not.toBeInTheDocument()
  })
})
