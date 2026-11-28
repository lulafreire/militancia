import { useMemo, useState } from 'react'
import Box from '@mui/material/Box'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import ToggleButton from '@mui/material/ToggleButton'
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/core/components/PageHeader'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { useDebouncedValue } from '@/core/hooks/useDebouncedValue'
import type { EventCategory } from '@/core/types/domain'
import { EventCard } from './components/EventCard'
import { flattenEventPages, useEventsPage } from './hooks/useEvents'

const CATEGORIES: EventCategory[] = ['assembleia', 'panfletagem', 'formacao', 'ato', 'outro']

export function EventsPage() {
  const { t } = useTranslation()
  const [search, setSearch] = useState('')
  const [city, setCity] = useState('all')
  const [category, setCategory] = useState<EventCategory | 'all'>('all')
  const [period, setPeriod] = useState<'upcoming' | 'past' | 'all'>('upcoming')
  const debouncedSearch = useDebouncedValue(search)

  const query = useMemo(
    () => ({
      q: debouncedSearch,
      period,
      ...(city === 'all' ? {} : { city }),
      ...(category === 'all' ? {} : { category }),
    }),
    [debouncedSearch, period, city, category],
  )

  const events = useEventsPage(query)
  const allEvents = useMemo(() => flattenEventPages(events.data), [events.data])

  const cityOptions = useMemo(
    () => Array.from(new Set(allEvents.map((event) => event.city))).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [allEvents],
  )

  return (
    <Box>
      <PageHeader title={t('events.title')} subtitle={t('app.tagline')} />

      <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField
              label={t('events.search')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              sx={{ flex: 1 }}
            />
            <TextField
              select
              label={t('events.city')}
              value={city}
              onChange={(event) => setCity(event.target.value)}
              sx={{ minWidth: 180 }}
            >
              <MenuItem value="all">{t('events.allCities')}</MenuItem>
              {cityOptions.map((option) => (
                <MenuItem key={option} value={option}>
                  {option}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label={t('events.category')}
              value={category}
              onChange={(event) => setCategory(event.target.value as EventCategory | 'all')}
              sx={{ minWidth: 180 }}
            >
              <MenuItem value="all">{t('events.allCategories')}</MenuItem>
              {CATEGORIES.map((option) => (
                <MenuItem key={option} value={option}>
                  {t(`events.categories.${option}`)}
                </MenuItem>
              ))}
            </TextField>
          </Stack>

          <ToggleButtonGroup
            size="small"
            exclusive
            value={period}
            onChange={(_event, value) => {
              if (value) setPeriod(value as 'upcoming' | 'past' | 'all')
            }}
            aria-label={t('events.period')}
          >
            <ToggleButton value="upcoming">{t('events.periodUpcoming')}</ToggleButton>
            <ToggleButton value="past">{t('events.periodPast')}</ToggleButton>
            <ToggleButton value="all">{t('events.periodAll')}</ToggleButton>
          </ToggleButtonGroup>
        </Stack>
      </Paper>

      {events.isLoading ? <LoadingState variant="cards" /> : null}
      {events.isError ? <ErrorState onRetry={() => void events.refetch()} /> : null}

      {events.data ? (
        allEvents.length === 0 ? (
          <Typography color="text.secondary">{t('common.empty')}</Typography>
        ) : (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
              gap: 2,
            }}
          >
            {allEvents.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </Box>
        )
      ) : null}
    </Box>
  )
}
