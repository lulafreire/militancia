import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Paper from '@mui/material/Paper'
import Snackbar from '@mui/material/Snackbar'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import HowToRegIcon from '@mui/icons-material/HowToReg'
import PlaceIcon from '@mui/icons-material/Place'
import ShareIcon from '@mui/icons-material/Share'
import { Link as RouterLink, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import {
  buildEventSharePayload,
  buildPublicEventUrl,
  shareContent,
} from '@/core/services/share.service'
import { formatDateTime, percent } from '@/core/utils/format'
import { getCheckInWindow, isCheckInOpen } from '@/core/services/checkInWindow'
import { useCheckIn, useEvent, useToggleRsvp } from './hooks/useEvents'

export function EventDetailPage() {
  const { t } = useTranslation()
  const { eventId } = useParams<{ eventId: string }>()
  const eventQuery = useEvent(eventId)
  const toggleRsvp = useToggleRsvp()
  const checkIn = useCheckIn()
  const [toast, setToast] = useState<string | null>(null)

  if (eventQuery.isLoading) return <LoadingState />
  if (eventQuery.isError || !eventQuery.data) {
    return <ErrorState onRetry={() => void eventQuery.refetch()} />
  }

  const event = eventQuery.data
  const filled = percent(event.rsvpCount, event.capacity)
  const isFull = event.rsvpCount >= event.capacity
  const checkInWindow = getCheckInWindow(event)
  const checkInOpen = isCheckInOpen(event)
  const nowMs = Date.now()

  const handleToggleRsvp = () => {
    toggleRsvp.mutate(event.id, {
      onSuccess: (updated) => {
        setToast(updated.hasRsvp ? t('events.confirmed') : t('events.cancelled'))
      },
      onError: (error) => {
        setToast(error instanceof Error ? error.message : t('common.error'))
      },
    })
  }

  const handleCheckIn = () => {
    checkIn.mutate(event.id, {
      onSuccess: () => setToast(t('events.checkedIn')),
      onError: (error) => {
        setToast(error instanceof Error ? error.message : t('common.error'))
      },
    })
  }

  const handleShare = async () => {
    const outcome = await shareContent(buildEventSharePayload(event.title, event.publicToken))
    if (outcome === 'clipboard') setToast(t('common.copied'))
  }

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(buildPublicEventUrl(event.publicToken))
      setToast(t('common.copied'))
    } catch {
      setToast(t('common.error'))
    }
  }

  return (
    <Box sx={{ maxWidth: 760 }}>
      <Button
        component={RouterLink}
        to="/eventos"
        startIcon={<ArrowBackIcon />}
        size="small"
        sx={{ mb: 2 }}
      >
        {t('events.title')}
      </Button>

      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Chip size="small" color="primary" label={event.city} />
            {event.hasRsvp ? (
              <Chip size="small" color="success" label={t('events.confirmed')} />
            ) : null}
            {event.checkedIn ? (
              <Chip size="small" color="info" label={t('events.checkedIn')} />
            ) : null}
          </Box>

          <Typography variant="h5" component="h1">
            {event.title}
          </Typography>

          <Typography variant="body1" color="text.secondary">
            {event.description}
          </Typography>

          <Divider />

          <Stack spacing={1}>
            <Typography variant="body2" sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              <CalendarMonthIcon fontSize="small" /> {formatDateTime(event.startsAt)}
            </Typography>
            <Typography variant="body2" sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              <PlaceIcon fontSize="small" /> {event.address} — {event.city}/{event.state}
            </Typography>
          </Stack>

          <Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
              <Typography variant="caption" color="text.secondary">
                {event.rsvpCount}/{event.capacity} {t('events.spots')}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {filled}%
              </Typography>
            </Box>
            <LinearProgress
              variant="determinate"
              value={filled}
              sx={{ borderRadius: 999, height: 8 }}
            />
          </Box>

          {isFull && !event.hasRsvp ? <Alert severity="warning">{t('events.full')}</Alert> : null}

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <Button
              variant={event.hasRsvp ? 'outlined' : 'contained'}
              onClick={handleToggleRsvp}
              disabled={toggleRsvp.isPending || (isFull && !event.hasRsvp)}
            >
              {event.hasRsvp ? t('events.cancelRsvp') : t('events.confirm')}
            </Button>
            {event.hasRsvp && !event.checkedIn ? (
              <Stack spacing={0.5}>
                <Button
                  variant="contained"
                  color="secondary"
                  startIcon={<HowToRegIcon />}
                  onClick={handleCheckIn}
                  disabled={checkIn.isPending || !checkInOpen}
                >
                  {t('events.checkIn')}
                </Button>
                {!checkInOpen ? (
                  <Typography variant="caption" color="text.secondary">
                    {nowMs < checkInWindow.opensAt
                      ? t('events.checkInOpensAt', {
                          date: formatDateTime(new Date(checkInWindow.opensAt).toISOString()),
                        })
                      : t('events.checkInClosed')}
                  </Typography>
                ) : null}
              </Stack>
            ) : null}
            <Box sx={{ flex: 1 }} />
            <Button startIcon={<ShareIcon />} onClick={() => void handleShare()}>
              {t('common.share')}
            </Button>
            <IconButton
              onClick={() => void handleCopyLink()}
              aria-label={t('common.copyLink')}
              title={t('common.copyLink')}
            >
              <ContentCopyIcon />
            </IconButton>
          </Stack>
        </Stack>
      </Paper>

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={3000}
        onClose={() => setToast(null)}
        message={toast}
      />
    </Box>
  )
}
