import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import type { MemberProfile } from '@/core/types/domain'
import { MemberProfilePage } from './MemberProfilePage'

const fetchMemberProfile = vi.hoisted(() => vi.fn())

vi.mock('./services/directory.service', () => ({
  DEFAULT_DIRECTORY_PAGE_SIZE: 12,
  fetchDirectoryMembers: vi.fn(),
  fetchMemberProfile,
}))

const authState = {
  isAuthenticated: true,
  member: { id: 'admin-1', name: 'Admin', role: 'admin', email: 'admin@exemplo.org' },
}

vi.mock('@/core/stores/auth.store', () => ({
  // Honra o seletor: os componentes leem `state.member?.role` para a hierarquia.
  useAuthStore: vi.fn((selector?: (state: typeof authState) => unknown) =>
    selector ? selector(authState) : authState,
  ),
}))

vi.mock('./services/directory.service', () => ({
  DEFAULT_DIRECTORY_PAGE_SIZE: 12,
  fetchDirectoryMembers: vi.fn(),
  fetchMemberProfile,
}))

const memberProfile: MemberProfile = {
  id: 'm1',
  name: 'Maria Silva',
  role: 'militante',
  city: 'Recife',
  state: 'PE',
  mapPrecision: 'district',
  engagementPoints: 42,
  bio: 'Ativista comunitária no bairro do Recife.',
  joinedAt: '2024-03-15T12:00:00.000Z',
}

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>
}

function renderMemberProfile(initialEntry = '/diretorio/m1') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <QueryClientProvider client={queryClient}>
        <Routes>
          <Route path="/diretorio/:memberId" element={<MemberProfilePage />} />
          <Route path="/diretorio" element={<LocationProbe />} />
          <Route path="/mapa" element={<LocationProbe />} />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

describe('MemberProfilePage', () => {
  beforeEach(() => {
    fetchMemberProfile.mockReset()
  })

  afterEach(() => {
    cleanup()
  })

  it('mostra o estado de carregamento enquanto busca o perfil', () => {
    fetchMemberProfile.mockReturnValue(new Promise(() => {}))

    renderMemberProfile()

    expect(screen.getByRole('status', { name: 'Carregando…' })).toBeInTheDocument()
    expect(fetchMemberProfile).toHaveBeenCalledWith('m1')
  })

  it('mostra erro quando a busca do perfil falha', async () => {
    fetchMemberProfile.mockRejectedValue(new Error('falha na rede'))

    renderMemberProfile()

    expect(await screen.findByText('Militante não encontrado.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
  })

  it('mostra erro quando o serviço não devolve o perfil do militante', async () => {
    fetchMemberProfile.mockResolvedValue(null as unknown as MemberProfile)

    renderMemberProfile()

    expect(await screen.findByText('Militante não encontrado.')).toBeInTheDocument()
  })

  it('permite tentar novamente após uma falha na busca', async () => {
    const user = userEvent.setup({ delay: null })
    fetchMemberProfile.mockRejectedValueOnce(new Error('falha na rede'))
    fetchMemberProfile.mockResolvedValueOnce(memberProfile)

    renderMemberProfile()

    expect(await screen.findByText('Militante não encontrado.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByRole('heading', { name: 'Maria Silva' })).toBeInTheDocument()
    expect(fetchMemberProfile).toHaveBeenCalledTimes(2)
  })

  it('exibe os dados públicos do militante', async () => {
    fetchMemberProfile.mockResolvedValue(memberProfile)

    renderMemberProfile()

    expect(await screen.findByRole('heading', { name: 'Maria Silva' })).toBeInTheDocument()
    expect(screen.getByText('Recife · PE')).toBeInTheDocument()
    expect(screen.getByText('Militante desde 15 de mar. de 2024')).toBeInTheDocument()
    expect(screen.getByText('Militante')).toBeInTheDocument()
    expect(screen.getByText('Bronze · 42 pts')).toBeInTheDocument()
    expect(screen.getByText('Ativista comunitária no bairro do Recife.')).toBeInTheDocument()
  })

  it('não exibe e-mail nem coordenadas do militante', async () => {
    const profileComDadosPrivados = {
      ...memberProfile,
      email: 'maria.silva@exemplo.com',
      lat: -8.0476,
      lng: -34.877,
    } as unknown as MemberProfile
    fetchMemberProfile.mockResolvedValue(profileComDadosPrivados)

    const { container } = renderMemberProfile()

    expect(await screen.findByRole('heading', { name: 'Maria Silva' })).toBeInTheDocument()
    expect(screen.queryByText('maria.silva@exemplo.com')).not.toBeInTheDocument()
    expect(container.textContent).not.toContain('-8.0476')
    expect(container.textContent).not.toContain('-34.877')
  })

  it('mostra o chip de precisão do bairro quando a localização é aproximada', async () => {
    fetchMemberProfile.mockResolvedValue(memberProfile)

    renderMemberProfile()

    expect(await screen.findByText('Bairro')).toBeInTheDocument()
  })

  it('hierarquia — militante vê o perfil reduzido (sem engajamento, sem mapa, sem precisão)', async () => {
    // O visualizador vira militante: o servidor omite mapPrecision e o front
    // esconde engajamento e o acesso à localização.
    authState.member = { id: 'm2', name: 'Bruno', role: 'militante', email: 'b@exemplo.org' }
    fetchMemberProfile.mockResolvedValue(memberProfile)

    renderMemberProfile()

    expect(await screen.findByRole('heading', { name: 'Maria Silva' })).toBeInTheDocument()
    expect(screen.queryByText('Bronze · 42 pts')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver no mapa' })).not.toBeInTheDocument()
    expect(screen.queryByText('Bairro')).not.toBeInTheDocument()
    authState.member = { id: 'admin-1', name: 'Admin', role: 'admin', email: 'admin@exemplo.org' }
  })

  it('mostra o chip de precisão aproximada quando o militante escolheu a precisão aproximada', async () => {
    fetchMemberProfile.mockResolvedValue({ ...memberProfile, mapPrecision: 'approx' })

    renderMemberProfile()

    expect(await screen.findByText('Aproximada')).toBeInTheDocument()
  })

  it('não mostra chip de precisão quando a localização é exata', async () => {
    fetchMemberProfile.mockResolvedValue({ ...memberProfile, mapPrecision: 'exact' })

    renderMemberProfile()

    expect(await screen.findByRole('heading', { name: 'Maria Silva' })).toBeInTheDocument()
    expect(screen.queryByText('Exata')).not.toBeInTheDocument()
  })

  it('navega para o mapa com o militante selecionado', async () => {
    const user = userEvent.setup({ delay: null })
    fetchMemberProfile.mockResolvedValue(memberProfile)

    renderMemberProfile()

    await user.click(await screen.findByRole('button', { name: 'Ver no mapa' }))

    expect(await screen.findByTestId('location')).toHaveTextContent('/mapa?militante=m1')
  })

  it('oferece um link de volta para o diretório', async () => {
    fetchMemberProfile.mockResolvedValue(memberProfile)

    renderMemberProfile()

    const link = await screen.findByRole('link', { name: 'Diretório de militantes' })
    expect(link).toHaveAttribute('href', '/diretorio')
  })

  it('omite a biografia quando o militante não preencheu', async () => {
    fetchMemberProfile.mockResolvedValue({ ...memberProfile, bio: undefined })

    renderMemberProfile()

    expect(await screen.findByRole('heading', { name: 'Maria Silva' })).toBeInTheDocument()
    expect(screen.queryByText('Ativista comunitária no bairro do Recife.')).not.toBeInTheDocument()
  })

  it('exibe a foto do militante quando existe avatar', async () => {
    fetchMemberProfile.mockResolvedValue({ ...memberProfile, avatarUrl: 'https://exemplo.com/a.png' })

    renderMemberProfile()

    expect(await screen.findByRole('img', { name: 'Maria Silva' })).toBeInTheDocument()
    expect(screen.queryByText('MS')).not.toBeInTheDocument()
  })

  it('exibe as iniciais quando o militante não tem foto', async () => {
    fetchMemberProfile.mockResolvedValue({ ...memberProfile, avatarUrl: undefined })

    renderMemberProfile()

    expect(await screen.findByText('MS')).toBeInTheDocument()
  })

  it('traduz o papel do militante no chip de perfil', async () => {
    fetchMemberProfile.mockResolvedValue({ ...memberProfile, role: 'dirigente' })

    renderMemberProfile()

    expect(await screen.findByText('Dirigente')).toBeInTheDocument()
  })

  it('traduz o papel de administrador no chip de perfil', async () => {
    fetchMemberProfile.mockResolvedValue({ ...memberProfile, role: 'admin' })

    renderMemberProfile()

    expect(await screen.findByText('Admin')).toBeInTheDocument()
  })

  it('mostra o nível máximo de engajamento quando não há próximo nível', async () => {
    fetchMemberProfile.mockResolvedValue({ ...memberProfile, engagementPoints: 1200 })

    renderMemberProfile()

    expect(await screen.findByText('Líder · 1.200 pts')).toBeInTheDocument()
  })
})
