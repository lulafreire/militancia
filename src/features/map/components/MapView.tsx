import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Typography from '@mui/material/Typography'
import LockIcon from '@mui/icons-material/Lock'
import PlaceIcon from '@mui/icons-material/Place'
import MapGL, {
  Marker,
  NavigationControl,
  Popup,
  ScaleControl,
  type MapRef,
} from 'react-map-gl/maplibre'
import 'maplibre-gl/dist/maplibre-gl.css'
import Supercluster, { type BBox, type ClusterProperties } from 'supercluster'
import { Link as RouterLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { appConfig, getMapStyle } from '@/core/config/appConfig'
import { EngagementChip } from '@/core/components/EngagementChip'
import { useTheme } from '@mui/material/styles'
import type { MapMember } from '@/core/types/domain'
import type { MapFlyTarget } from '../types'

interface MapViewProps {
  members: MapMember[]
  flyToTarget?: MapFlyTarget | null
  height?: number
  /** Notifica os limites da área visível (para carregar só a viewport). */
  onViewportChange?: (bounds: {
    west: number
    south: number
    east: number
    north: number
  }) => void
  /** Exibe o link para o perfil no popup (padrão: true). */
  showProfileLink?: boolean
}

interface MarkerProperties {
  memberId: string
}

export function MapView({
  members,
  flyToTarget,
  height = 560,
  onViewportChange,
  showProfileLink = true,
}: MapViewProps) {
  const { t } = useTranslation()
  const theme = useTheme()
  const mapRef = useRef<MapRef | null>(null)
  const [viewState, setViewState] = useState<{
    longitude: number
    latitude: number
    zoom: number
  }>({
    longitude: appConfig.map.initialLongitude,
    latitude: appConfig.map.initialLatitude,
    zoom: appConfig.map.initialZoom,
  })
  const [bbox, setBbox] = useState<BBox>([-180, -90, 180, 90])
  const [zoomLevel, setZoomLevel] = useState<number>(appConfig.map.initialZoom)
  const [selected, setSelected] = useState<MapMember | null>(null)

  const membersById = useMemo(
    () => new Map(members.map((member) => [member.id, member])),
    [members],
  )

  const index = useMemo(() => {
    const cluster = new Supercluster<MarkerProperties>({
      radius: appConfig.map.clusterRadius,
      maxZoom: appConfig.map.clusterMaxZoom,
      minPoints: 2,
    })
    cluster.load(
      members.map((member) => ({
        type: 'Feature' as const,
        properties: { memberId: member.id },
        geometry: {
          type: 'Point' as const,
          coordinates: [member.lng, member.lat] as [number, number],
        },
      })),
    )
    return cluster
  }, [members])

  const clusters = useMemo(
    () => index.getClusters(bbox, Math.round(zoomLevel)),
    [index, bbox, zoomLevel],
  )

  const syncViewport = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    const bounds = map.getBounds()
    const nextBbox: BBox = [
      bounds.getWest(),
      bounds.getSouth(),
      bounds.getEast(),
      bounds.getNorth(),
    ]
    setBbox(nextBbox)
    setZoomLevel(map.getZoom())
    onViewportChange?.({
      west: nextBbox[0],
      south: nextBbox[1],
      east: nextBbox[2],
      north: nextBbox[3],
    })
  }, [onViewportChange])

  useEffect(() => {
    setSelected(null)
    syncViewport()
  }, [members, syncViewport])

  useEffect(() => {
    if (!flyToTarget) return
    mapRef.current?.flyTo({
      center: [flyToTarget.lng, flyToTarget.lat],
      zoom: flyToTarget.zoom,
      duration: 900,
    })
  }, [flyToTarget])

  return (
    <Box sx={{ height, borderRadius: 3, overflow: 'hidden', position: 'relative' }}>
      <MapGL
        ref={mapRef}
        {...viewState}
        mapStyle={getMapStyle()}
        onMove={(event) => setViewState(event.viewState)}
        onLoad={syncViewport}
        onMoveEnd={syncViewport}
        maxZoom={appConfig.map.maxZoom}
        minZoom={appConfig.map.minZoom}
        style={{ width: '100%', height: '100%' }}
      >
        <NavigationControl position="top-right" />
        <ScaleControl position="bottom-left" />

        {clusters.map((feature) => {
          const [lng, lat] = feature.geometry.coordinates
          const properties = feature.properties as MarkerProperties & Partial<ClusterProperties>

          if (properties.cluster) {
            const clusterId = properties.cluster_id as number
            const count = properties.point_count as number
            return (
              <Marker key={`cluster-${clusterId}`} longitude={lng} latitude={lat} anchor="center">
                <Box
                  component="button"
                  type="button"
                  data-testid="map-marker"
                  aria-label={`${count} ${t('map.members')} agrupados`}
                  onClick={(event) => {
                    event.stopPropagation()
                    const expansionZoom = index.getClusterExpansionZoom(clusterId)
                    mapRef.current?.easeTo({
                      center: [lng, lat],
                      zoom: Math.min(expansionZoom, appConfig.map.maxZoom),
                      duration: 600,
                    })
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return
                    event.preventDefault()
                    const expansionZoom = index.getClusterExpansionZoom(clusterId)
                    mapRef.current?.easeTo({
                      center: [lng, lat],
                      zoom: Math.min(expansionZoom, appConfig.map.maxZoom),
                      duration: 600,
                    })
                  }}
                  sx={{
                    width: 38,
                    height: 38,
                    padding: 0,
                    borderRadius: '50%',
                    bgcolor: 'primary.main',
                    color: 'primary.contrastText',
                    border: '3px solid',
                    borderColor: theme.palette.background.paper,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: 2,
                  }}
                >
                  {count}
                </Box>
              </Marker>
            )
          }

          const member = properties.memberId ? membersById.get(properties.memberId) : undefined
          if (!member) return null

          return (
            <Marker key={member.id} longitude={member.lng} latitude={member.lat} anchor="bottom">
              <Box
                component="button"
                type="button"
                data-testid="map-marker"
                aria-label={`${t('map.members')}: ${member.name}`}
                aria-pressed={selected?.id === member.id}
                onClick={(event) => {
                  event.stopPropagation()
                  setSelected(member)
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  setSelected(member)
                }}
                sx={{
                  width: 28,
                  height: 28,
                  padding: 0,
                  borderRadius: '50% 50% 50% 0',
                  transform: 'rotate(-45deg)',
                  bgcolor: member.coordinatesObfuscated ? 'secondary.main' : 'primary.main',
                  border: '2px solid',
                  borderColor: theme.palette.background.paper,
                  boxShadow: 1,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <PlaceIcon sx={{ fontSize: 15, color: '#fff', transform: 'rotate(45deg)' }} />
              </Box>
            </Marker>
          )
        })}

        {selected ? (
          <Popup
            longitude={selected.lng}
            latitude={selected.lat}
            anchor="top"
            offset={14}
            onClose={() => setSelected(null)}
            closeOnClick={false}
            maxWidth="260px"
          >
            <Box sx={{ p: 0.5 }}>
              <Typography variant="subtitle2">{selected.name}</Typography>
              <Typography variant="caption" color="text.secondary" display="block">
                {selected.city} · {selected.state}
              </Typography>
              <Box sx={{ mt: 1, display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                <EngagementChip points={selected.engagementPoints} showPoints={false} />
                {selected.coordinatesObfuscated ? (
                  <Chip
                    size="small"
                    variant="outlined"
                    icon={<LockIcon />}
                    label={t('map.obfuscated')}
                  />
                ) : null}
              </Box>
              {showProfileLink ? (
                <Button
                  component={RouterLink}
                  to={`/diretorio/${selected.id}`}
                  size="small"
                  sx={{ mt: 1 }}
                >
                  {t('directory.openProfile')}
                </Button>
              ) : null}
            </Box>
          </Popup>
        ) : null}
      </MapGL>
    </Box>
  )
}
