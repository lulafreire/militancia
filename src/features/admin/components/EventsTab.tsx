import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import AddIcon from '@mui/icons-material/Add'
import EditIcon from '@mui/icons-material/Edit'
import { useTranslation } from 'react-i18next'
import { formatDateTime } from '@/core/utils/format'
import type { Event } from '@/core/types/domain'
import { useEventsPage } from '@/features/events/hooks/useEvents'
import { useCancelEvent } from '@/features/events/hooks/useEvents'
import { EventFormDialog } from './EventFormDialog'

/** Gestão de eventos pelo admin (P1-02/P1-03). */
export function EventsTab() {
  const { t } = useTranslation()
  const events = useEventsPage({ period: 'all', pageSize: 50 })
  const cancelEvent = useCancelEvent()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Event | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const items = (events.data?.pages ?? []).flatMap((page) => page.items)

  const handleCancel = (event: Event) => {
    cancelEvent.mutate(event.id, {
      onSuccess: () => setFeedback(t('events.status.cancelled')),
      onError: (error) => setFeedback(error instanceof Error ? error.message : t('common.error')),
    })
  }

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={1} justifyContent="flex-end">
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => {
            setEditing(null)
            setDialogOpen(true)
          }}
        >
          {t('admin.createEvent')}
        </Button>
      </Stack>

      {feedback ? (
        <Alert severity="success" onClose={() => setFeedback(null)}>
          {feedback}
        </Alert>
      ) : null}

      {items.length === 0 ? (
        <Typography color="text.secondary">{t('admin.events.empty')}</Typography>
      ) : (
        <Stack spacing={1.5}>
          {items.map((event) => (
            <Paper key={event.id} variant="outlined" sx={{ p: 2 }}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={1.5}
                alignItems={{ xs: 'flex-start', sm: 'center' }}
              >
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle2" fontWeight={700}>
                    {event.title}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block">
                    {formatDateTime(event.startsAt)} · {event.city}/{event.state} ·{' '}
                    {event.rsvpCount}/{event.capacity} {t('events.spots')}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  {event.status === 'cancelled' ? (
                    <Chip size="small" color="error" label={t('events.status.cancelled')} />
                  ) : (
                    <Chip size="small" color="success" label={t('events.status.scheduled')} />
                  )}
                  <Chip size="small" variant="outlined" label={t(`events.categories.${event.category}`)} />
                  <Button
                    size="small"
                    startIcon={<EditIcon />}
                    onClick={() => {
                      setEditing(event)
                      setDialogOpen(true)
                    }}
                  >
                    {t('common.edit')}
                  </Button>
                  {event.status !== 'cancelled' ? (
                    <Button size="small" color="error" onClick={() => handleCancel(event)}>
                      {t('admin.events.cancel')}
                    </Button>
                  ) : null}
                </Stack>
              </Stack>
            </Paper>
          ))}
        </Stack>
      )}

      <EventFormDialog
        open={dialogOpen}
        event={editing}
        onClose={() => setDialogOpen(false)}
        onSaved={() => setFeedback(t('common.saveChanges'))}
      />
    </Stack>
  )
}
