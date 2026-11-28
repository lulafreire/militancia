import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import type { AuditEntry } from '@/core/types/domain'
import { AuditTab } from './AuditTab'

const hooks = vi.hoisted(() => ({
  useAuditLog: vi.fn(),
}))

vi.mock('../hooks/useAdminSummary', () => ({
  useAuditLog: () => hooks.useAuditLog(),
}))

function makeEntry(overrides: Partial<AuditEntry> = {}): AuditEntry {
  return {
    id: 'audit-1',
    actorId: 'admin-1',
    actorName: 'Elisa Rocha',
    action: 'member.role_updated',
    targetType: 'member',
    targetId: 'member-2',
    createdAt: '2026-11-20T12:00:00.000Z',
    details: 'Papel alterado para coordenador',
    ...overrides,
  }
}

describe('AuditTab', () => {
  beforeEach(() => {
    hooks.useAuditLog.mockReset()
  })

  afterEach(() => {
    cleanup()
  })

  it('mostra o erro quando o registro não pode ser carregado', () => {
    hooks.useAuditLog.mockReturnValue({ data: undefined, isError: true })

    render(<AuditTab />)

    expect(screen.getByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
  })

  it('informa quando não há ações registradas', () => {
    hooks.useAuditLog.mockReturnValue({ data: [], isError: false })

    render(<AuditTab />)

    expect(screen.getByText('Nenhuma ação registrada.')).toBeInTheDocument()
  })

  it('lista as ações auditadas com responsável, alvo e detalhes', () => {
    hooks.useAuditLog.mockReturnValue({ data: [makeEntry()], isError: false })

    render(<AuditTab />)

    expect(screen.getByRole('columnheader', { name: 'Quando' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Responsável' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Ação' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Alvo' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Detalhes' })).toBeInTheDocument()
    expect(screen.getByText('Elisa Rocha')).toBeInTheDocument()
    expect(screen.getByText('member.role_updated')).toBeInTheDocument()
    expect(screen.getByText('member · member-2')).toBeInTheDocument()
    expect(screen.getByText('Papel alterado para coordenador')).toBeInTheDocument()
  })

  it('usa um traço quando a ação não tem detalhes', () => {
    hooks.useAuditLog.mockReturnValue({
      data: [makeEntry({ details: undefined })],
      isError: false,
    })

    render(<AuditTab />)

    expect(screen.getByText('—')).toBeInTheDocument()
  })
})
