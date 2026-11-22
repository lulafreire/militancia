import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import FormControlLabel from '@mui/material/FormControlLabel'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Switch from '@mui/material/Switch'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import MyLocationIcon from '@mui/icons-material/MyLocation'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import { useTranslation } from 'react-i18next'
import { useMapFiltersStore } from '@/core/stores/mapFilters.store'
import type { MapPrecision, MemberRole } from '@/core/types/domain'

interface MapFiltersProps {
  cities: string[]
  locating: boolean
  performanceMode: boolean
  onLocate: () => void
  onTogglePerformance: () => void
}

const ROLE_OPTIONS: Array<{ value: MemberRole; label: string }> = [
  { value: 'militante', label: 'Militante' },
  { value: 'coordenador', label: 'Coordenador(a)' },
  { value: 'admin', label: 'Admin' },
]

export function MapFilters({
  cities,
  locating,
  performanceMode,
  onLocate,
  onTogglePerformance,
}: MapFiltersProps) {
  const { t } = useTranslation()
  const selectedCities = useMapFiltersStore((state) => state.cities)
  const roles = useMapFiltersStore((state) => state.roles)
  const precision = useMapFiltersStore((state) => state.precision)
  const toggleCity = useMapFiltersStore((state) => state.toggleCity)
  const toggleRole = useMapFiltersStore((state) => state.toggleRole)
  const setPrecision = useMapFiltersStore((state) => state.setPrecision)
  const reset = useMapFiltersStore((state) => state.reset)

  const handleRoles = (_event: unknown, next: MemberRole[]) => {
    roles.filter((role) => !next.includes(role)).forEach(toggleRole)
    next.filter((role) => !roles.includes(role)).forEach(toggleRole)
  }

  return (
    <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
      <Stack spacing={2}>
        <Autocomplete
          multiple
          options={cities}
          value={selectedCities}
          onChange={(_event, value) => {
            selectedCities.filter((city) => !value.includes(city)).forEach(toggleCity)
            value.filter((city) => !selectedCities.includes(city)).forEach(toggleCity)
          }}
          renderInput={(params) => <TextField {...params} label={t('map.cities')} />}
        />

        <Box
          sx={{
            display: 'flex',
            gap: 2,
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          <ToggleButtonGroup
            size="small"
            value={roles}
            onChange={handleRoles}
            aria-label={t('map.roles')}
          >
            {ROLE_OPTIONS.map((option) => (
              <ToggleButton key={option.value} value={option.value}>
                {option.label}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>

          <TextField
            select
            size="small"
            label={t('map.precision')}
            value={precision}
            onChange={(event) => setPrecision(event.target.value as MapPrecision | 'all')}
            sx={{ minWidth: 170 }}
          >
            <MenuItem value="all">{t('map.showAll')}</MenuItem>
            <MenuItem value="exact">{t('map.exact')}</MenuItem>
            <MenuItem value="approx">{t('map.approx')}</MenuItem>
            <MenuItem value="district">{t('map.district')}</MenuItem>
          </TextField>

          <Button size="small" startIcon={<RestartAltIcon />} onClick={reset}>
            {t('common.clear')}
          </Button>

          <Box sx={{ flex: 1 }} />

          <Button
            size="small"
            startIcon={<MyLocationIcon />}
            onClick={onLocate}
            disabled={locating}
          >
            {t('map.locate')}
          </Button>

          <FormControlLabel
            control={
              <Switch size="small" checked={performanceMode} onChange={onTogglePerformance} />
            }
            label={t('map.loadTest')}
          />
        </Box>
      </Stack>
    </Paper>
  )
}
