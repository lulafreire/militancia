import { useCallback, useMemo, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/core/components/PageHeader'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { useGeocodeSearch } from '@/core/hooks/useGeocodeSearch'
import { useMapFiltersStore } from '@/core/stores/mapFilters.store'
import { useMapMembers } from './hooks/useMapMembers'
import { generatePerformanceMembers, type MapBounds } from './services/memberMap.service'
import { MapFilters } from './components/MapFilters'
import { MapView } from './components/MapView'
import type { MapFlyTarget } from './types'

const PERFORMANCE_COUNT = 480

export function MapPage() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const cities = useMapFiltersStore((state) => state.cities)
  const roles = useMapFiltersStore((state) => state.roles)
  const precision = useMapFiltersStore((state) => state.precision)
  const query = useMapFiltersStore((state) => state.query)
  const setQuery = useMapFiltersStore((state) => state.setQuery)

  const [performanceMode, setPerformanceMode] = useState(false)
  const [locating, setLocating] = useState(false)
  const [flyTarget, setFlyTarget] = useState<MapFlyTarget | null>(null)
  const [locationError, setLocationError] = useState<string | null>(null)
  const [bounds, setBounds] = useState<MapBounds | undefined>(undefined)
  const geocode = useGeocodeSearch()

  // Carrega apenas os pontos da área visível (P1-06).
  const membersQuery = useMapMembers(bounds)

  const allMembers = useMemo(() => {
    const base = membersQuery.data ?? []
    if (!performanceMode) return base
    return [...base, ...generatePerformanceMembers(PERFORMANCE_COUNT)]
  }, [membersQuery.data, performanceMode])

  const displayedMembers = useMemo(
    () =>
      allMembers.filter((member) => {
        const matchesCity = cities.length === 0 || cities.includes(member.city)
        const matchesRole = roles.length === 0 || roles.includes(member.role)
        const matchesPrecision = precision === 'all' || member.mapPrecision === precision
        const normalizedQuery = query.trim().toLocaleLowerCase('pt-BR')
        const matchesQuery =
          normalizedQuery.length === 0 ||
          member.name.toLocaleLowerCase('pt-BR').includes(normalizedQuery) ||
          member.city.toLocaleLowerCase('pt-BR').includes(normalizedQuery)
        return matchesCity && matchesRole && matchesPrecision && matchesQuery
      }),
    [allMembers, cities, roles, precision, query],
  )

  const cityOptions = useMemo(
    () =>
      Array.from(new Set((membersQuery.data ?? []).map((member) => member.city))).sort((a, b) =>
        a.localeCompare(b, 'pt-BR'),
      ),
    [membersQuery.data],
  )

  const handleViewportChange = useCallback((next: MapBounds) => {
    setBounds((current) => {
      if (
        current &&
        Math.abs(current.west - next.west) < 0.01 &&
        Math.abs(current.south - next.south) < 0.01 &&
        Math.abs(current.east - next.east) < 0.01 &&
        Math.abs(current.north - next.north) < 0.01
      ) {
        return current
      }
      return next
    })
  }, [])

  const handleLocate = () => {
    if (!navigator.geolocation) {
      setLocationError(t('map.locationUnsupported'))
      return
    }

    setLocationError(null)
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setFlyTarget({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          zoom: 13,
          nonce: Date.now(),
        })
        setLocating(false)
      },
      (error) => {
        setLocationError(
          error.code === error.PERMISSION_DENIED
            ? t('map.locationDenied')
            : error.code === error.TIMEOUT
              ? t('map.locationTimeout')
              : t('map.locationFailed'),
        )
        setLocating(false)
      },
      { timeout: 10_000 },
    )
  }

  const focusedMemberId = searchParams.get('militante')

  return (
    <Box>
      <PageHeader
        title={t('map.title')}
        subtitle={`${displayedMembers.length} ${t('map.members')}`}
      />

      <Alert severity="info" icon={false} sx={{ mb: 2 }}>
        {t('map.privacyNote')}
      </Alert>

      {locationError ? (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setLocationError(null)}>
          {locationError}
        </Alert>
      ) : null}

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Stack spacing={1.5}>
          <TextField
            label={t('map.searchMembers')}
            placeholder={t('map.searchMembersPlaceholder')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            size="small"
          />

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <TextField
              label={t('map.searchAddress')}
              value={geocode.query}
              onChange={(event) => geocode.setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  void geocode.search()
                }
              }}
              sx={{ flex: 1 }}
            />
            <Button
              variant="outlined"
              onClick={() => void geocode.search()}
              disabled={geocode.isSearching || geocode.query.trim().length < 3}
              startIcon={geocode.isSearching ? <CircularProgress size={16} /> : null}
            >
              {t('map.search')}
            </Button>
          </Stack>

          {geocode.error ? (
            <Alert
              severity="error"
              action={
                <Button
                  type="button"
                  color="inherit"
                  size="small"
                  onClick={() => void geocode.search()}
                >
                  {t('common.retry')}
                </Button>
              }
            >
              {geocode.error}
            </Alert>
          ) : null}

          {geocode.results.length > 0 ? (
            <Stack spacing={0.5} aria-label={t('map.searchResults')}>
              {geocode.results.map((result) => (
                <Button
                  key={`${result.label}-${result.lat}-${result.lng}`}
                  variant="text"
                  onClick={() => {
                    setFlyTarget({ lat: result.lat, lng: result.lng, zoom: 12, nonce: Date.now() })
                    geocode.clear()
                  }}
                  sx={{ justifyContent: 'flex-start', textAlign: 'left' }}
                >
                  {result.label}
                </Button>
              ))}
              <Typography variant="caption" color="text.secondary">
                {t('map.geocoderAttribution')}
              </Typography>
            </Stack>
          ) : null}
        </Stack>
      </Paper>

      <MapFilters
        cities={cityOptions}
        locating={locating}
        performanceMode={performanceMode}
        onLocate={handleLocate}
        onTogglePerformance={() => setPerformanceMode((current) => !current)}
      />

      {membersQuery.isLoading ? <LoadingState variant="map" minHeight={480} /> : null}
      {membersQuery.isError ? <ErrorState onRetry={() => void membersQuery.refetch()} /> : null}

      {membersQuery.data ? (
        <>
          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 3, overflow: 'hidden' }}>
            <MapView
              members={displayedMembers}
              flyToTarget={flyTarget}
              height={560}
              onViewportChange={handleViewportChange}
            />
          </Box>
          {displayedMembers.length === 0 ? (
            <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
              {t('map.noMembersForQuery')}
            </Typography>
          ) : null}
          {performanceMode ? (
            <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
              {t('map.performanceMode', { count: displayedMembers.length })}
            </Typography>
          ) : null}
          {focusedMemberId ? (
            <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
              {t('directory.openProfile')}: {focusedMemberId}
            </Typography>
          ) : null}
        </>
      ) : null}
    </Box>
  )
}
