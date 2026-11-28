import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import { useMapFiltersStore } from '@/core/stores/mapFilters.store'
import type { MapMember } from '@/core/types/domain'
import type * as MemberMapService from './services/memberMap.service'
import { MapPage } from './MapPage'

const fetchMapMembers = vi.hoisted(() => vi.fn())
const searchAddress = vi.hoisted(() => vi.fn())

vi.mock('./services/memberMap.service', async (importOriginal) => {
  const actual = await importOriginal<typeof MemberMapService>()
  return { ...actual, fetchMapMembers }
})

vi.mock('@/core/services/geocoding.service', () => ({
  searchAddress,
  isGeocodingAbortError: (error: unknown) =>
    error instanceof DOMException ? error.name === 'AbortError' : false,
}))

interface MockMapViewProps {
  members: MapMember[]
  flyToTarget?: { lat: number; lng: number; zoom: number; nonce: number } | null
  onViewportChange?: (bounds: {
    west: number
    south: number
    east: number
    north: number
  }) => void
}

const mapViewMock = vi.hoisted(() => ({ calls: [] as unknown[] }))

vi.mock('@/features/map/components/MapView', async () => {
  const React = await import('react')

  function MapViewMock(props: MockMapViewProps) {
    mapViewMock.calls.push(props)
    return React.createElement(
      'div',
      { 'data-testid': 'map-view' },
      React.createElement('span', null, `marcadores: ${props.members.length}`),
    )
  }

  return { MapView: MapViewMock }
})

function createMember(overrides: Partial<MapMember> = {}): MapMember {
  return {
    id: 'member-1',
    name: 'Ana Souza',
    email: 'ana.souza@militancia.org',
    role: 'coordenador',
    city: 'São Paulo',
    state: 'SP',
    lat: -23.5,
    lng: -46.6,
    mapPrecision: 'exact',
    engagementPoints: 320,
    bio: 'Coordenação estadual.',
    joinedAt: '2023-02-11T12:00:00.000Z',
    onboardingCompleted: true,
    coordinatesObfuscated: false,
    ...overrides,
  }
}

const ana = createMember()
const bruno = createMember({
  id: 'member-2',
  name: 'Bruno Lima',
  city: 'Recife',
  state: 'PE',
  lat: -8.05,
  lng: -34.88,
})

function renderMapPage(initialPath = '/mapa') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <QueryClientProvider client={queryClient}>
        <MapPage />
      </QueryClientProvider>
    </MemoryRouter>,
  )
}

function installGeolocation(options: {
  supported?: boolean
  onSuccess?: (success: (position: unknown) => void) => void
  onError?: (error: (error: unknown) => void) => void
}) {
  if (options.supported === false) {
    Reflect.deleteProperty(navigator, 'geolocation')
    return
  }

  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: vi.fn(
        (success: (position: unknown) => void, error: (error: unknown) => void) => {
          options.onSuccess?.(success)
          options.onError?.(error)
        },
      ),
    },
  })
}

function lastMapViewProps(): MockMapViewProps {
  return mapViewMock.calls[mapViewMock.calls.length - 1] as MockMapViewProps
}

describe('MapPage', () => {
  beforeEach(() => {
    fetchMapMembers.mockReset()
    searchAddress.mockReset()
    mapViewMock.calls = []
    useMapFiltersStore.getState().reset()
    localStorage.clear()
    fetchMapMembers.mockResolvedValue([ana, bruno])
    searchAddress.mockResolvedValue([])
    installGeolocation({ supported: true })
  })

  afterEach(() => {
    cleanup()
    useMapFiltersStore.getState().reset()
    Reflect.deleteProperty(navigator, 'geolocation')
  })

  it('mostra o carregamento enquanto busca os militantes', () => {
    fetchMapMembers.mockReturnValue(new Promise(() => undefined))

    renderMapPage()

    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.queryByTestId('map-view')).not.toBeInTheDocument()
  })

  it('exibe os militantes carregados no mapa', async () => {
    renderMapPage()

    expect(await screen.findByTestId('map-view')).toHaveTextContent('marcadores: 2')
    expect(screen.getByText('2 militantes')).toBeInTheDocument()
  })

  it('filtra os marcadores pela busca textual', async () => {
    const user = userEvent.setup()
    renderMapPage()

    await screen.findByTestId('map-view')

    await user.type(screen.getByLabelText('Buscar militante'), 'Bruno')

    await waitFor(() => {
      expect(screen.getByTestId('map-view')).toHaveTextContent('marcadores: 1')
    })

    await user.clear(screen.getByLabelText('Buscar militante'))
    await user.type(screen.getByLabelText('Buscar militante'), 'ninguem')

    await waitFor(() => {
      expect(screen.getByTestId('map-view')).toHaveTextContent('marcadores: 0')
    })
    expect(screen.getByText('Nenhum marcador corresponde à busca.')).toBeInTheDocument()
  })

  it('busca um endereço e recentraliza o mapa no resultado escolhido', async () => {
    const user = userEvent.setup()
    searchAddress.mockResolvedValue([
      { label: 'Praça da Sé, São Paulo - SP', lat: -23.55, lng: -46.63 },
    ])

    renderMapPage()
    await screen.findByTestId('map-view')

    await user.type(screen.getByLabelText('Buscar endereço'), 'Praça da Sé')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))

    const result = await screen.findByRole('button', { name: 'Praça da Sé, São Paulo - SP' })
    await user.click(result)

    await waitFor(() => {
      expect(lastMapViewProps().flyToTarget).toEqual(
        expect.objectContaining({ lat: -23.55, lng: -46.63, zoom: 12 }),
      )
    })
  })

  it('mostra o erro da busca de endereço e permite tentar novamente', async () => {
    const user = userEvent.setup()
    searchAddress.mockRejectedValue(new Error('serviço indisponível'))

    renderMapPage()
    await screen.findByTestId('map-view')

    await user.type(screen.getByLabelText('Buscar endereço'), 'Praça da Sé')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))

    expect(
      await screen.findByText('Não foi possível buscar o endereço. Tente novamente.'),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    await waitFor(() => {
      expect(searchAddress).toHaveBeenCalledTimes(2)
    })
  })

  it('usa a localização do navegador para centralizar o mapa', async () => {
    const user = userEvent.setup()
    installGeolocation({
      supported: true,
      onSuccess: (success) => success({ coords: { latitude: -22.9, longitude: -43.2 } }),
    })

    renderMapPage()
    await screen.findByTestId('map-view')

    await user.click(screen.getByRole('button', { name: 'Minha localização' }))

    await waitFor(() => {
      expect(lastMapViewProps().flyToTarget).toEqual(
        expect.objectContaining({ lat: -22.9, lng: -43.2, zoom: 13 }),
      )
    })
  })

  it('avisa quando a permissão de localização é negada', async () => {
    const user = userEvent.setup()
    installGeolocation({
      supported: true,
      onError: (error) => error({ code: 1, PERMISSION_DENIED: 1, TIMEOUT: 3 }),
    })

    renderMapPage()
    await screen.findByTestId('map-view')

    await user.click(screen.getByRole('button', { name: 'Minha localização' }))

    expect(
      await screen.findByText('Permissão de localização negada. Você pode selecionar um local no mapa.'),
    ).toBeInTheDocument()
  })

  it('avisa quando a localização demora demais', async () => {
    const user = userEvent.setup()
    installGeolocation({
      supported: true,
      onError: (error) => error({ code: 3, PERMISSION_DENIED: 1, TIMEOUT: 3 }),
    })

    renderMapPage()
    await screen.findByTestId('map-view')

    await user.click(screen.getByRole('button', { name: 'Minha localização' }))

    expect(
      await screen.findByText('A localização demorou demais para ser obtida. Tente novamente.'),
    ).toBeInTheDocument()
  })

  it('avisa quando o dispositivo não oferece localização', async () => {
    const user = userEvent.setup()
    installGeolocation({ supported: false })

    renderMapPage()
    await screen.findByTestId('map-view')

    await user.click(screen.getByRole('button', { name: 'Minha localização' }))

    expect(
      await screen.findByText('Este dispositivo não oferece localização.'),
    ).toBeInTheDocument()
  })

  it('ativa o modo de teste com centenas de marcadores', async () => {
    const user = userEvent.setup()
    renderMapPage()

    await screen.findByTestId('map-view')

    await user.click(
      screen.getByRole('switch', { name: 'Simular 500 pontos (teste de performance)' }),
    )

    await waitFor(() => {
      expect(screen.getByTestId('map-view')).toHaveTextContent('marcadores: 482')
    })
    expect(screen.getByText(/Modo de teste: 482 marcadores/)).toBeInTheDocument()
  })

  it('mostra o militante focado vindo do diretório', async () => {
    renderMapPage('/mapa?militante=member-1')

    expect(await screen.findByText('Ver perfil: member-1')).toBeInTheDocument()
  })

  it('recarrega os membros quando a área visível muda', async () => {
    renderMapPage()
    await screen.findByTestId('map-view')

    expect(fetchMapMembers).toHaveBeenLastCalledWith(undefined)

    const props = lastMapViewProps()
    props.onViewportChange?.({ west: -50, south: -20, east: -40, north: -10 })

    await waitFor(() => {
      expect(fetchMapMembers).toHaveBeenLastCalledWith({
        west: -50,
        south: -20,
        east: -40,
        north: -10,
      })
    })
  })

  it('permite tentar novamente quando a busca de militantes falha', async () => {
    const user = userEvent.setup()
    fetchMapMembers.mockRejectedValue(new Error('falha na API'))

    renderMapPage()

    expect(await screen.findByText('Algo deu errado. Tente novamente.')).toBeInTheDocument()

    fetchMapMembers.mockResolvedValue([ana])
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    expect(await screen.findByTestId('map-view')).toHaveTextContent('marcadores: 1')
  })
})
