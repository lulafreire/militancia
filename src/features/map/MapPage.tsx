import { useEffect, useMemo, useState } from 'react'
import Alert from '@mui/material/Alert'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/core/components/PageHeader'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { useDebouncedValue } from '@/core/hooks/useDebouncedValue'
import { searchAddress } from '@/core/services/geocoding.service'
import { useMapFiltersStore } from '@/core/stores/mapFilters.store'
import type { GeocodingResult } from '@/core/types/domain'
import { useMapMembers } from './hooks/useMapMembers'
import { generatePerformanceMembers } from './services/memberMap.service'
import { MapFilters } from './components/MapFilters'
import { MapView } from './components/MapView'
import type { MapFlyTarget } from './types'

const PERFORMANCE_COUNT = 480

export function MapPage() {
  const { t } = useTranslation()
  const membersQuery = useMapMembers()
  const cities = useMapFiltersStore((state) => state.cities)
  const roles = useMapFiltersStore((state) => state.roles)
  const precision = useMapFiltersStore((state) => state.precision)

  const [performanceMode, setPerformanceMode] = useState(false)
  const [locating, setLocating] = useState(false)
  const [flyTarget, setFlyTarget] = useState<MapFlyTarget | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchOptions, setSearchOptions] = useState<GeocodingResult[]>([])
  const [searching, setSearching] = useState(false)

  const debouncedSearch = useDebouncedValue(searchQuery, 450)

  useEffect(() => {
    let active = true
    if (debouncedSearch.trim().length < 3) {
      setSearchOptions([])
      return
    }
    setSearching(true)
    searchAddress(debouncedSearch)
      .then((results) => {
        if (active) setSearchOptions(results)
      })
      .catch(() => {
        if (active) setSearchOptions([])
      })
      .finally(() => {
        if (active) setSearching(false)
      })
    return () => {
      active = false
    }
  }, [debouncedSearch])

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
        return matchesCity && matchesRole && matchesPrecision
      }),
    [allMembers, cities, roles, precision],
  )

  const cityOptions = useMemo(
    () =>
      Array.from(new Set((membersQuery.data ?? []).map((member) => member.city))).sort((a, b) =>
        a.localeCompare(b, 'pt-BR'),
      ),
    [membersQuery.data],
  )

  const handleLocate = () => {
    if (!navigator.geolocation) return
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
      () => setLocating(false),
      { timeout: 10_000 },
    )
  }

  return (
    <Box>
      <PageHeader
        title={t('map.title')}
        subtitle={`${displayedMembers.length} ${t('map.members')}`}
      />

      <Alert severity="info" icon={false} sx={{ mb: 2 }}>
        {t('map.privacyNote')}
      </Alert>

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Autocomplete
          options={searchOptions}
          loading={searching}
          filterOptions={(items) => items}
          getOptionLabel={(option) => option.label}
          inputValue={searchQuery}
          onInputChange={(_event, value) => setSearchQuery(value)}
          onChange={(_event, value) => {
            if (!value) return
            setFlyTarget({ lat: value.lat, lng: value.lng, zoom: 12, nonce: Date.now() })
          }}
          noOptionsText={t('common.empty')}
          renderInput={(params) => <TextField {...params} label={t('map.searchAddress')} />}
        />
      </Paper>

      <MapFilters
        cities={cityOptions}
        locating={locating}
        performanceMode={performanceMode}
        onLocate={handleLocate}
        onTogglePerformance={() => setPerformanceMode((current) => !current)}
      />

      {membersQuery.isLoading ? <LoadingState minHeight={480} /> : null}
      {membersQuery.isError ? <ErrorState onRetry={() => void membersQuery.refetch()} /> : null}

      {membersQuery.data ? (
        <>
          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 3, overflow: 'hidden' }}>
            <MapView members={displayedMembers} flyToTarget={flyTarget} height={560} />
          </Box>
          {performanceMode ? (
            <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
              Modo de teste: {displayedMembers.length} marcadores (OpenStreetMap + supercluster)
            </Typography>
          ) : null}
        </>
      ) : null}
    </Box>
  )
}
