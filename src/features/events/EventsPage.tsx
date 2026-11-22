import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/core/components/PageHeader'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { EventCard } from './components/EventCard'
import { useEvents } from './hooks/useEvents'

export function EventsPage() {
  const { t } = useTranslation()
  const events = useEvents()

  return (
    <Box>
      <PageHeader title={t('events.title')} subtitle={t('app.tagline')} />

      {events.isLoading ? <LoadingState /> : null}
      {events.isError ? <ErrorState onRetry={() => void events.refetch()} /> : null}

      {events.data ? (
        events.data.length === 0 ? (
          <Typography color="text.secondary">{t('common.empty')}</Typography>
        ) : (
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
              gap: 2,
            }}
          >
            {events.data.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </Box>
        )
      ) : null}
    </Box>
  )
}
