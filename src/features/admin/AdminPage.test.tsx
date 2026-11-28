import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import type { AdminSummary, MapMember, Member } from '@/core/types/domain'
import { AdminPage } from './AdminPage'

const fetchAdminSummary = vi.hoisted(() => vi.fn())
const fetchMapMembers = vi.hoisted(() => vi.fn())

interface ChildrenProps {
  children?: ReactNode
}

vi.mock('recharts', async () => {
  const React = await import('react')
  const Passthrough = ({ children }: ChildrenProps) =>
    React.createElement('div', { 'data-testid': 'chart' }, children)

  return {
    Bar: () => null,
    BarChart: Passthrough,
    CartesianGrid: () => null,
    Cell: () => null,
    Legend: () => null,
    Pie: () => null,
    PieChart: Passthrough,
    ResponsiveContainer: Passthrough,
    Tooltip: () => null,
    XAxis: () => null,
    YAxis: () => null,
  }
})

vi.mock('@/features/map/components/MapView', async () => {
  const React = await import('react')
  return {
    MapView: ({ members }: { members: MapMember[] }) =>
      React.createElement(
        'div',
        { 'data-testid': 'admin-map' },
        `${members.length} Locations no mapa`,
      ),
  }
})

vi.mock('./services/admin.service', () => ({ fetchAdminSummary }))
vi.mock('../map/services/memberMap.service', () => ({ fetchMapMembers }))

const member: Member = {
  id: 'member-1',
  name: 'Elisa Rocha',
  email: 'elisa.rocha@militancia.org',
  role: 'admin',
  city: 'Belo Horizonte',
  state: 'MG',
  lat: -19.9167,
  lng: -43.9345,
  mapPrecision: 'district',
  engagementPoints: 1200,
  bio: 'Secretaria nacional.',
  joinedAt: '2021-05-30T12:00:00.000Z',
  onboardingCompleted: true,
}

const mapMembers: MapMember[] = [
  {
    ...member,
    id: 'member-2',
    name: 'Ana Souza',
    coordinatesObfuscated: false,
  },
  {
    ...member,
    id: 'member-3',
    name: 'Diego Ferreira',
    mapPrecision: 'approx',
    coordinatesObfuscated: true,
  },
]

const summary: AdminSummary = {
  totalMembers: 20,
  totalPosts: 12,
  totalEvents: 4,
  totalRsvps: 8,
  topMilitants: [{ member, points: member.engagementPoints, level: 'lider' }],
  postsByAuthor: [{ name: 'Elisa Rocha', posts: 3 }],
  membersByLevel: [
    { level: 'Líder', count: 1, color: '#9C27B0' },
    { level: 'Bronze', count: 8, color: '#A1887F' },
  ],
}

function renderAdmin() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AdminPage />
    </QueryClientProvider>,
  )
}

describe('AdminPage', () => {
  beforeEach(() => {
    fetchAdminSummary.mockReset()
    fetchMapMembers.mockReset()
    fetchMapMembers.mockResolvedValue(mapMembers)
  })

  afterEach(() => {
    cleanup()
  })

  it('mostra o estado de carregamento enquanto o resumo é buscado', () => {
    fetchAdminSummary.mockReturnValue(new Promise(() => undefined))

    renderAdmin()

    expect(screen.getByRole('status', { name: 'Carregando…' })).toBeInTheDocument()
  })

  it('permite tentar novamente quando o resumo falha', async () => {
    const user = userEvent.setup()
    fetchAdminSummary.mockRejectedValue(new Error('falha'))

    renderAdmin()

    expect(await screen.findByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    await waitFor(() => expect(fetchAdminSummary).toHaveBeenCalledTimes(2))
  })

  it('renderiza totais, ranking e dados geográficos', async () => {
    fetchAdminSummary.mockResolvedValue(summary)

    renderAdmin()

    expect(
      await screen.findByRole('heading', { name: 'Painel administrativo' }),
    ).toBeInTheDocument()
    // "Militantes" e "Eventos" aparecem também como abas do painel.
    expect(screen.getAllByText('Militantes')).toHaveLength(2)
    expect(screen.getByText('Publicações')).toBeInTheDocument()
    expect(screen.getAllByText('Eventos')).toHaveLength(2)
    expect(screen.getByText('RSVPs')).toBeInTheDocument()
    expect(screen.getByText('20')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('Elisa Rocha')).toBeInTheDocument()
    expect(screen.getByTestId('admin-map')).toHaveTextContent('2 Locations no mapa')
    expect(screen.getByText('2 militantes · 50% com localização aproximada')).toBeInTheDocument()
  })
})
