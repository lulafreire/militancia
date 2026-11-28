import type { ReactNode } from 'react'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@/core/i18n'
import type { MapMember } from '@/core/types/domain'
import { MapView } from './MapView'

const mapApi = vi.hoisted(() => ({
  easeTo: vi.fn(),
  flyTo: vi.fn(),
}))

interface MockMapRef {
  getBounds: () => {
    getWest: () => number
    getSouth: () => number
    getEast: () => number
    getNorth: () => number
  }
  getZoom: () => number
  easeTo: (options: unknown) => void
  flyTo: (options: unknown) => void
}

interface MockMapGLProps {
  children?: ReactNode
}

vi.mock('react-map-gl/maplibre', async () => {
  const React = await import('react')

  const MapGL = React.forwardRef<MockMapRef, MockMapGLProps>(function MapGL({ children }, ref) {
    React.useImperativeHandle(
      ref,
      () => ({
        getBounds: () => ({
          getWest: () => -180,
          getSouth: () => -90,
          getEast: () => 180,
          getNorth: () => 90,
        }),
        getZoom: () => 3.6,
        easeTo: mapApi.easeTo,
        flyTo: mapApi.flyTo,
      }),
      [],
    )

    return React.createElement('div', { 'data-testid': 'map' }, children)
  })

  function Marker({ children }: { children?: ReactNode }) {
    return React.createElement(React.Fragment, null, children)
  }

  function Popup({ children }: { children?: ReactNode }) {
    return React.createElement('div', { 'data-testid': 'map-popup' }, children)
  }

  return {
    default: MapGL,
    Marker,
    Popup,
    NavigationControl: () => null,
    ScaleControl: () => null,
  }
})

function createMember(overrides: Partial<MapMember> = {}): MapMember {
  return {
    id: 'member-1',
    name: 'Ana Souza',
    email: 'ana.souza@militancia.org',
    role: 'coordenador',
    city: 'São Paulo',
    state: 'SP',
    lat: -20,
    lng: -50,
    mapPrecision: 'exact',
    engagementPoints: 320,
    bio: 'Coordenação estadual.',
    joinedAt: '2023-02-11T12:00:00.000Z',
    onboardingCompleted: true,
    coordinatesObfuscated: false,
    ...overrides,
  }
}

const isolatedMember = createMember()
const protectedMember = createMember({
  id: 'member-2',
  name: 'Bruno Lima',
  city: 'Recife',
  state: 'PE',
  lat: 20,
  lng: 50,
  mapPrecision: 'district',
  engagementPoints: 45,
  coordinatesObfuscated: true,
})
const clusterMembers = [
  createMember({
    id: 'cluster-1',
    name: 'Carla Mendes',
    lat: 0,
    lng: 0,
  }),
  createMember({
    id: 'cluster-2',
    name: 'Diego Ferreira',
    lat: 0,
    lng: 0,
  }),
]

describe('MapView', () => {
  beforeEach(() => {
    mapApi.easeTo.mockClear()
    mapApi.flyTo.mockClear()
  })

  afterEach(() => {
    cleanup()
  })

  // O popup do mapa navega para o perfil do militante, logo exige contexto de router.
  function renderMap(ui: ReactNode) {
    return render(<MemoryRouter>{ui}</MemoryRouter>)
  }

  it('nomeia marcadores e abre o popup do militante', async () => {
    const user = userEvent.setup()
    renderMap(<MapView members={[isolatedMember]} />)

    const marker = screen.getByRole('button', { name: 'militantes: Ana Souza' })
    expect(marker).toHaveAttribute('aria-pressed', 'false')

    await user.click(marker)

    expect(marker).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('map-popup')).toHaveTextContent('Ana Souza')
    expect(screen.getByTestId('map-popup')).toHaveTextContent('São Paulo · SP')
    expect(screen.getByTestId('map-popup')).not.toHaveTextContent('Localização protegida')
  })

  it.each(['{Enter}', ' '])('abre o popup com a tecla %s', async (key) => {
    const user = userEvent.setup()
    renderMap(<MapView members={[isolatedMember]} />)

    const marker = screen.getByRole('button', { name: 'militantes: Ana Souza' })
    marker.focus()
    await user.keyboard(key)

    expect(screen.getByTestId('map-popup')).toHaveTextContent('Ana Souza')
  })

  it('indica quando a localização exibida está protegida', async () => {
    const user = userEvent.setup()
    renderMap(<MapView members={[protectedMember]} />)

    await user.click(screen.getByRole('button', { name: 'militantes: Bruno Lima' }))

    expect(screen.getByTestId('map-popup')).toHaveTextContent('Recife · PE')
    expect(screen.getByTestId('map-popup')).toHaveTextContent('Localização protegida')
  })

  it('expande um cluster pelo clique e pelo teclado', async () => {
    const user = userEvent.setup()
    renderMap(<MapView members={clusterMembers} />)

    const cluster = screen.getByRole('button', { name: '2 militantes agrupados' })
    await user.click(cluster)

    expect(mapApi.easeTo).toHaveBeenCalledTimes(1)
    expect(mapApi.easeTo).toHaveBeenCalledWith(
      expect.objectContaining({
        center: [0, 0],
        zoom: expect.any(Number),
        duration: 600,
      }),
    )

    mapApi.easeTo.mockClear()
    cluster.focus()
    await user.keyboard('{Enter}')

    expect(mapApi.easeTo).toHaveBeenCalledTimes(1)
    expect(mapApi.easeTo).toHaveBeenCalledWith(
      expect.objectContaining({
        center: [0, 0],
        zoom: expect.any(Number),
        duration: 600,
      }),
    )
  })

  it('navega programaticamente para o alvo solicitado', async () => {
    renderMap(
      <MapView
        members={[isolatedMember]}
        flyToTarget={{ lat: -10, lng: -40, zoom: 8, nonce: 1 }}
      />,
    )

    await waitFor(() => {
      expect(mapApi.flyTo).toHaveBeenCalledWith({
        center: [-40, -10],
        zoom: 8,
        duration: 900,
      })
    })
  })

  it('fecha o popup quando a lista de membros muda', async () => {
    const user = userEvent.setup()
    const { rerender } = renderMap(<MapView members={[isolatedMember]} />)

    await user.click(screen.getByRole('button', { name: 'militantes: Ana Souza' }))
    expect(screen.getByTestId('map-popup')).toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <MapView members={[isolatedMember, protectedMember]} />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.queryByTestId('map-popup')).not.toBeInTheDocument()
    })
  })
})
