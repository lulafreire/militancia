import type { ReactNode } from 'react'
import { cleanup, render } from '@testing-library/react'
import { act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MiniMap } from './MiniMap'

interface MapMockProps {
  longitude: number
  latitude: number
  zoom: number
  onMove: (event: {
    viewState: { longitude: number; latitude: number; zoom: number }
  }) => void
  onClick: (event: { lngLat: { lat: number; lng: number } }) => void
  children?: ReactNode
}

interface MarkerMockProps {
  longitude: number
  latitude: number
  onDragEnd: (event: { lngLat: { lat: number; lng: number } }) => void
}

const mapMock = vi.hoisted(() => ({
  props: null as unknown,
  markerProps: null as unknown,
}))

vi.mock('react-map-gl/maplibre', async () => {
  const React = await import('react')

  function MapMock(props: Record<string, unknown>) {
    mapMock.props = props
    return React.createElement(
      'div',
      { 'data-testid': 'map' },
      props.children as React.ReactNode,
    )
  }

  function MarkerMock(props: Record<string, unknown>) {
    mapMock.markerProps = props
    return React.createElement('div', { 'data-testid': 'marker' })
  }

  return { default: MapMock, Marker: MarkerMock }
})

describe('MiniMap', () => {
  beforeEach(() => {
    mapMock.props = null
    mapMock.markerProps = null
  })

  afterEach(() => {
    cleanup()
  })

  it('renderiza o mapa com a posição recebida', () => {
    render(<MiniMap lat={-23.55} lng={-46.63} onChange={vi.fn()} />)

    const props = mapMock.props as MapMockProps
    expect(props.latitude).toBe(-23.55)
    expect(props.longitude).toBe(-46.63)
    expect(props.zoom).toBe(12)
  })

  it('atualiza a visão quando as coordenadas mudam', () => {
    const { rerender } = render(<MiniMap lat={-23.55} lng={-46.63} onChange={vi.fn()} />)

    rerender(<MiniMap lat={-22.97} lng={-43.18} onChange={vi.fn()} />)

    const props = mapMock.props as MapMockProps
    expect(props.latitude).toBe(-22.97)
    expect(props.longitude).toBe(-43.18)
  })

  it('notifica a nova posição quando o usuário toca no mapa', () => {
    const onChange = vi.fn()
    render(<MiniMap lat={-23.55} lng={-46.63} onChange={onChange} />)

    const props = mapMock.props as MapMockProps
    act(() => {
      props.onClick({ lngLat: { lat: -22.9, lng: -43.2 } })
    })

    expect(onChange).toHaveBeenCalledWith(-22.9, -43.2)
  })

  it('notifica a nova posição quando o marcador é arrastado', () => {
    const onChange = vi.fn()
    render(<MiniMap lat={-23.55} lng={-46.63} onChange={onChange} />)

    const props = mapMock.markerProps as MarkerMockProps
    expect(props.latitude).toBe(-23.55)
    expect(props.longitude).toBe(-46.63)

    act(() => {
      props.onDragEnd({ lngLat: { lat: -23.1, lng: -46.9 } })
    })

    expect(onChange).toHaveBeenCalledWith(-23.1, -46.9)
  })

  it('atualiza a visão quando o mapa é movido', () => {
    render(<MiniMap lat={-23.55} lng={-46.63} onChange={vi.fn()} />)

    const props = mapMock.props as MapMockProps
    act(() => {
      props.onMove({ viewState: { longitude: -45, latitude: -20, zoom: 14 } })
    })

    const updated = mapMock.props as MapMockProps
    expect(updated.longitude).toBe(-45)
    expect(updated.latitude).toBe(-20)
    expect(updated.zoom).toBe(14)
  })
})
