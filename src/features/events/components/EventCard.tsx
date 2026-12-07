import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import LinearProgress from '@mui/material/LinearProgress'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth'
import PlaceIcon from '@mui/icons-material/Place'
import PeopleIcon from '@mui/icons-material/People'
import { Link as RouterLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { formatDateTime, percent } from '@/core/utils/format'
import type { Event } from '@/core/types/domain'

export function EventCard({ event }: { event: Event }) {
  const { t } = useTranslation()
  const filled = percent(event.rsvpCount, event.capacity)

  return (
    <Paper
      variant="outlined"
      sx={{ p: 2, height: '100%', display: 'flex', flexDirection: 'column' }}
    >
      <Stack direction="row" spacing={2} sx={{ flex: 1 }}>
        <Box
          sx={{
            width: 56,
            height: 56,
            borderRadius: 2,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <CalendarMonthIcon fontSize="small" />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="subtitle1" fontWeight={700} lineHeight={1.3}>
            {event.title}
          </Typography>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ display: 'flex', gap: 0.5, alignItems: 'center', mt: 0.5 }}
          >
            <CalendarMonthIcon fontSize="inherit" /> {formatDateTime(event.startsAt)}
          </Typography>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }}
          >
            <PlaceIcon fontSize="inherit" /> {event.city} · {event.state}
          </Typography>
        </Box>
        {event.hasRsvp ? <Chip size="small" color="success" label={t('events.confirmed')} /> : null}
        {event.hasWaitlist ? (
          <Chip size="small" color="warning" label={t('events.waitlisted')} />
        ) : null}
        {event.status === 'cancelled' ? (
          <Chip size="small" color="error" label={t('events.status.cancelled')} />
        ) : null}
      </Stack>

      <Stack direction="row" spacing={0.75} sx={{ mt: 1.5, flexWrap: 'wrap', gap: 0.75 }}>
        <Chip size="small" variant="outlined" label={t(`events.categories.${event.category}`)} />
        {event.endsAt ? (
          <Chip size="small" variant="outlined" label={`${t('events.endsAt')}: ${formatDateTime(event.endsAt)}`} />
        ) : null}
      </Stack>

      <Box sx={{ mt: 2 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}
          >
            <PeopleIcon fontSize="inherit" /> {event.rsvpCount}/{event.capacity} {t('events.spots')}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {filled}%
          </Typography>
        </Box>
        <LinearProgress
          variant="determinate"
          value={filled}
          aria-label={t('events.capacityProgress', {
            event: event.title,
            count: event.rsvpCount,
            capacity: event.capacity,
            percentage: filled,
          })}
          aria-valuetext={`${event.rsvpCount}/${event.capacity} (${filled}%)`}
          sx={{ borderRadius: 999, height: 6 }}
        />
        {event.waitlistCount > 0 ? (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
            {t('events.waitlistCount', { count: event.waitlistCount })}
          </Typography>
        ) : null}
      </Box>

      <Box sx={{ mt: 2, display: 'flex', justifyContent: 'flex-end' }}>
        <Button component={RouterLink} to={`/eventos/${event.id}`} size="small">
          {t('common.seeMore')}
        </Button>
      </Box>
    </Paper>
  )
}
