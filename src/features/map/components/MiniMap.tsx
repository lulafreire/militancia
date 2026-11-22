import { useEffect, useState } from 'react'
import Map, { Marker } from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import { appConfig, getMapStyle } from '@/core/config/appConfig'

interface MiniMapProps {
  lat: number
  lng: number
  onChange: (lat: number, lng: number) => void
  height?: number
}

// Mapa compacto para escolher a própria localização (arraste o marcador ou toque no mapa).
export function MiniMap({ lat, lng, onChange, height = 260 }: MiniMapProps) {
  const [viewState, setViewState] = useState({
    longitude: lng,
    latitude: lat,
    zoom: 12,
  })

  useEffect(() => {
    setViewState((current) => ({ ...current, latitude: lat, longitude: lng }))
  }, [lat, lng])

  return (
    <Map
      {...viewState}
      mapStyle={getMapStyle()}
      style={{ height, borderRadius: 12 }}
      onMove={(event) => setViewState(event.viewState)}
      onClick={(event) => onChange(event.lngLat.lat, event.lngLat.lng)}
      dragRotate={false}
      maxZoom={appConfig.map.maxZoom}
      minZoom={3}
    >
      <Marker
        longitude={lng}
        latitude={lat}
        anchor="bottom"
        draggable
        onDragEnd={(event) => onChange(event.lngLat.lat, event.lngLat.lng)}
        color="#C62828"
      />
    </Map>
  )
}
