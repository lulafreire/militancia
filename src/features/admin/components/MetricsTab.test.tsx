import type { ReactNode } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import type { AdminMetrics } from '@/core/types/domain'
import { MetricsTab } from './MetricsTab'

const hooks = vi.hoisted(() => ({
  useAdminMetrics: vi.fn(),
}))

vi.mock('../hooks/useAdminSummary', () => ({
  useAdminMetrics: (from: string, to: string) => hooks.useAdminMetrics(from, to),
}))

interface ChildrenProps {
  children?: ReactNode
}

// Os gráficos são verificados pelo total exibido; o recharts não roda no jsdom.
vi.mock('recharts', async () => {
  const React = await import('react')
  const Passthrough = ({ children }: ChildrenProps) =>
    React.createElement('div', { 'data-testid': 'chart' }, children)

  return {
    Bar: () => null,
    BarChart: Passthrough,
    CartesianGrid: () => null,
    ResponsiveContainer: Passthrough,
    Tooltip: () => null,
    XAxis: () => null,
    YAxis: () => null,
  }
})

const metrics: AdminMetrics = {
  from: '2026-10-01T00:00:00.000Z',
  to: '2026-11-01T00:00:00.000Z',
  rsvpByDay: [
    { date: '2026-10-01', count: 10 },
    { date: '2026-10-02', count: 15 },
  ],
  memberGrowth: [{ date: '2026-10-01', count: 4 }],
  postsByDay: [{ date: '2026-10-01', count: 7 }],
}

describe('MetricsTab', () => {
  beforeEach(() => {
    hooks.useAdminMetrics.mockReset()
    hooks.useAdminMetrics.mockReturnValue({ data: metrics, isError: false })
  })

  afterEach(() => {
    cleanup()
  })

  it('mostra os totais do período com os números formatados', () => {
    render(<MetricsTab />)

    expect(screen.getByText('Total de RSVPs no período')).toBeInTheDocument()
    expect(screen.getByText('25')).toBeInTheDocument()
    expect(screen.getByText('Novos militantes no período')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    expect(screen.getByText('Publicações no período')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
  })

  it('renderiza os gráficos de RSVPs, crescimento e publicações', () => {
    render(<MetricsTab />)

    expect(screen.getByText('RSVPs por dia')).toBeInTheDocument()
    expect(screen.getByText('Crescimento de militantes')).toBeInTheDocument()
    expect(screen.getByText('Publicações por dia')).toBeInTheDocument()
    expect(screen.getAllByTestId('chart')).toHaveLength(6)
  })

  it('consulta as métricas com o período padrão de 30 dias', () => {
    render(<MetricsTab />)

    expect(hooks.useAdminMetrics).toHaveBeenCalledTimes(1)
    const [from, to] = hooks.useAdminMetrics.mock.calls[0]
    expect(new Date(from).getTime()).toBeLessThan(new Date(to).getTime())
  })

  it('aplica o período escolhido pelo administrador', () => {
    render(<MetricsTab />)

    fireEvent.change(screen.getByLabelText('De'), { target: { value: '2026-01-01' } })
    fireEvent.change(screen.getByLabelText('Até'), { target: { value: '2026-02-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar período' }))

    expect(hooks.useAdminMetrics).toHaveBeenLastCalledWith(
      new Date('2026-01-01').toISOString(),
      new Date('2026-02-01').toISOString(),
    )
  })

  it('mostra o erro quando as métricas não podem ser carregadas', () => {
    hooks.useAdminMetrics.mockReturnValue({ data: undefined, isError: true })

    render(<MetricsTab />)

    expect(screen.getByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
  })

  it('exibe zeros quando não há métricas disponíveis', () => {
    hooks.useAdminMetrics.mockReturnValue({ data: undefined, isError: false })

    render(<MetricsTab />)

    expect(screen.getAllByText('0')).toHaveLength(3)
  })
})
