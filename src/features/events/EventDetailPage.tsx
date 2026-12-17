import { useEffect, useMemo, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import HowToRegIcon from '@mui/icons-material/HowToReg'
import PlaceIcon from '@mui/icons-material/Place'
import QrCodeScannerIcon from '@mui/icons-material/QrCodeScanner'
import ShareIcon from '@mui/icons-material/Share'
import { Link as RouterLink, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { FeedbackSnackbar } from '@/core/components/FeedbackSnackbar'
import { QrCode } from '@/core/components/QrCode'
import { buildIcs, buildIcsFilename, eventToCalendarInput } from '@/core/services/calendar.service'
import { buildCsv, downloadCsv, downloadTextFile } from '@/core/services/csvExport.service'
import { buildCheckInUrl } from '@/core/services/qrcode.service'
import {
  buildEventSharePayload,
  buildPublicEventUrl,
  shareContent,
} from '@/core/services/share.service'
import { formatDate, formatDateTime, percent } from '@/core/utils/format'
import { getCheckInWindow, isCheckInOpen } from '@/core/services/checkInWindow'
import { useAuthStore } from '@/core/stores/auth.store'
import { MapView } from '@/features/map/components/MapView'
import {
  useCheckIn,
  useCheckInWithCode,
  useConfirmRsvp,
  useCancelRsvp,
  useEvent,
  useEventAttendees,
} from './hooks/useEvents'

export function EventDetailPage() {
  const { t } = useTranslation()
  const { eventId } = useParams<{ eventId: string }>()
  const [searchParams] = useSearchParams()
  const eventQuery = useEvent(eventId)
  const confirmRsvp = useConfirmRsvp()
  const cancelRsvp = useCancelRsvp()
  const checkIn = useCheckIn()
  const checkInWithCode = useCheckInWithCode()
  const attendees = useEventAttendees(eventId)
  const member = useAuthStore((state) => state.member)

  const [feedback, setFeedback] = useState<{
    message: string
    severity: 'success' | 'error'
    actionLabel?: string
    onAction?: () => void
  } | null>(null)
  const [confirmingCancellation, setConfirmingCancellation] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [showAttendees, setShowAttendees] = useState(false)
  const [manualCode, setManualCode] = useState('')

  const codeFromQuery = searchParams.get('code') ?? ''

  // Check-in feito pela leitura do QR code (link com ?code=...).
  useEffect(() => {
    if (!codeFromQuery || !eventId || !eventQuery.data) return
    checkInWithCode.mutate(
      { eventId, code: codeFromQuery },
      {
        onSuccess: () => setFeedback({ message: t('events.qrDone'), severity: 'success' }),
        onError: (error) =>
          setFeedback({
            message: error instanceof Error ? error.message : t('common.error'),
            severity: 'error',
          }),
      },
    )
    // Executa uma única vez por código recebido na URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codeFromQuery, eventId, eventQuery.data?.id])

  const qrValue = useMemo(() => {
    if (!eventQuery.data) return ''
    const origin = typeof window === 'undefined' ? '' : window.location.origin
    return buildCheckInUrl(origin, eventQuery.data.id, eventQuery.data.checkInCode)
  }, [eventQuery.data])

  if (eventQuery.isLoading) return <LoadingState variant="detail" />
  if (eventQuery.isError || !eventQuery.data) {
    return <ErrorState onRetry={() => void eventQuery.refetch()} />
  }

  const event = eventQuery.data
  const filled = percent(event.rsvpCount, event.capacity)
  const isFull = event.rsvpCount >= event.capacity
  const checkInWindow = getCheckInWindow(event)
  const checkInOpen = isCheckInOpen(event)
  const nowMs = Date.now()
  const isCancelled = event.status === 'cancelled'
  const canManage = member?.role === 'admin' || member?.role === 'coordenador'

  const handleConfirmRsvp = () => {
    confirmRsvp.mutate(event.id, {
      onSuccess: (resultado) => {
        // C7 — sem rede a confirmação foi enfileirada e sincroniza ao voltar.
        if ('queued' in resultado) {
          setFeedback({ message: t('events.rsvpQueued'), severity: 'success' })
          return
        }
        setFeedback({
          message: resultado.hasWaitlist
            ? t('events.waitlistNotice', { count: resultado.waitlistCount })
            : t('events.confirmed'),
          severity: 'success',
        })
      },
      onError: (error) => {
        setFeedback({
          message: error instanceof Error ? error.message : t('common.error'),
          severity: 'error',
          actionLabel: t('common.retry'),
          onAction: handleConfirmRsvp,
        })
      },
    })
  }

  const handleCancelRsvp = () => {
    cancelRsvp.mutate(event.id, {
      onSuccess: () => {
        setFeedback({ message: t('events.cancelled'), severity: 'success' })
      },
      onError: (error) => {
        setFeedback({
          message: error instanceof Error ? error.message : t('common.error'),
          severity: 'error',
          actionLabel: t('common.retry'),
          onAction: handleCancelRsvp,
        })
      },
    })
  }

  const handleToggleRsvp = () => {
    // Confirmado ou na fila: o toggle cancela/sai da fila (com confirmação).
    if (event.hasRsvp || event.hasWaitlist) {
      setConfirmingCancellation(true)
      return
    }
    handleConfirmRsvp()
  }

  const handleCheckIn = () => {
    checkIn.mutate(event.id, {
      onSuccess: () => setFeedback({ message: t('events.checkedIn'), severity: 'success' }),
      onError: (error) => {
        setFeedback({
          message: error instanceof Error ? error.message : t('common.error'),
          severity: 'error',
          actionLabel: t('common.retry'),
          onAction: handleCheckIn,
        })
      },
    })
  }

  const handleManualCheckIn = () => {
    const value = manualCode.trim()
    if (!value) return
    checkInWithCode.mutate(
      { eventId: event.id, code: value },
      {
        onSuccess: () => {
          setManualCode('')
          setFeedback({ message: t('events.qrDone'), severity: 'success' })
        },
        onError: (error) =>
          setFeedback({
            message: error instanceof Error ? error.message : t('common.error'),
            severity: 'error',
          }),
      },
    )
  }

  const handleShare = async () => {
    const outcome = await shareContent(buildEventSharePayload(event.title, event.publicToken))
    if (outcome === 'clipboard') {
      setFeedback({ message: t('common.copied'), severity: 'success' })
    }
  }

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(buildPublicEventUrl(event.publicToken))
      setFeedback({ message: t('common.copied'), severity: 'success' })
    } catch {
      setFeedback({
        message: t('common.clipboardError'),
        severity: 'error',
        actionLabel: t('common.retry'),
        onAction: () => void handleCopyLink(),
      })
    }
  }

  const handleDownloadCalendar = () => {
    const url = buildPublicEventUrl(event.publicToken)
    const content = buildIcs(eventToCalendarInput(event, url))
    downloadTextFile(buildIcsFilename(event), content, 'text/calendar')
    setFeedback({ message: t('events.calendarDone'), severity: 'success' })
  }

  const handleExportAttendees = () => {
    const rows = attendees.data ?? []
    const csv = buildCsv(rows, [
      { header: t('events.attendeeColumns.name'), value: (row) => row.name },
      { header: t('events.attendeeColumns.email'), value: (row) => row.email ?? '' },
      { header: t('events.attendeeColumns.phone'), value: (row) => row.phone ?? '' },
      { header: t('events.attendeeColumns.source'), value: (row) => t(`events.attendeeSources.${row.source}`) },
      { header: t('events.attendeeColumns.status'), value: (row) => t(`events.attendeeStatuses.${row.status}`) },
      { header: t('events.attendeeColumns.registeredAt'), value: (row) => formatDateTime(row.registeredAt) },
      { header: t('events.attendeeColumns.checkedInAt'), value: (row) => (row.checkedInAt ? formatDateTime(row.checkedInAt) : '') },
    ])
    downloadCsv(`inscritos-${event.id}.csv`, csv)
    setFeedback({ message: t('events.exportDone'), severity: 'success' })
  }

  return (
    <Box sx={{ maxWidth: 900 }}>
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
            <Chip size="small" variant="outlined" label={t(`events.categories.${event.category}`)} />
            {event.area ? (
              <Chip
                size="small"
                variant="outlined"
                color="primary"
                label={t(`interests.${event.area}`)}
              />
            ) : null}
            {event.hasRsvp ? (
              <Chip size="small" color="success" label={t('events.confirmed')} />
            ) : null}
            {event.hasWaitlist ? (
              <Chip size="small" color="warning" label={t('events.waitlisted')} />
            ) : null}
            {event.checkedIn ? (
              <Chip size="small" color="info" label={t('events.checkedIn')} />
            ) : null}
            {isCancelled ? (
              <Chip size="small" color="error" label={t('events.status.cancelled')} />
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
            {event.endsAt ? (
              <Typography variant="body2" sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                <CalendarMonthIcon fontSize="small" /> {t('events.endsAt')}: {formatDateTime(event.endsAt)}
              </Typography>
            ) : null}
            <Typography variant="body2" sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              <PlaceIcon fontSize="small" /> {event.address} — {event.city}/{event.state}
            </Typography>
            {event.recurrence ? (
              <Typography variant="body2" color="text.secondary">
                {t('events.recurrence')}: {t(`events.recurrenceFrequencies.${event.recurrence.frequency}`)}
              </Typography>
            ) : null}
          </Stack>

          <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
            <MapView
              members={[
                {
                  id: `event-${event.id}`,
                  name: event.title,
                  email: '',
                  role: 'militante',
                  city: event.city,
                  state: event.state,
                  lat: event.lat,
                  lng: event.lng,
                  mapPrecision: 'exact',
                  engagementPoints: 0,
                  joinedAt: event.createdAt,
                  onboardingCompleted: true,
                  coordinatesObfuscated: false,
                },
              ]}
              height={280}
            />
          </Box>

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
              aria-label={t('events.capacityProgress', {
                event: event.title,
                count: event.rsvpCount,
                capacity: event.capacity,
                percentage: filled,
              })}
              aria-valuetext={`${event.rsvpCount}/${event.capacity} (${filled}%)`}
              sx={{ borderRadius: 999, height: 8 }}
            />
            {event.waitlistCount > 0 ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                {t('events.waitlistCount', { count: event.waitlistCount })}
              </Typography>
            ) : null}
          </Box>

          {isCancelled ? <Alert severity="warning">{t('events.cancelledEvent')}</Alert> : null}
          {isFull && !event.hasRsvp && !event.hasWaitlist ? (
            <Alert severity="warning">{t('events.full')}</Alert>
          ) : null}
          {event.hasWaitlist ? (
            <Alert severity="info">{t('events.waitlistNotice', { count: event.waitlistCount })}</Alert>
          ) : null}

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <Button
              variant={event.hasRsvp || event.hasWaitlist ? 'outlined' : 'contained'}
              onClick={handleToggleRsvp}
              disabled={confirmRsvp.isPending || cancelRsvp.isPending || isCancelled}
            >
              {event.hasRsvp
                ? t('events.cancelRsvp')
                : event.hasWaitlist
                  ? t('events.leaveWaitlist')
                  : isFull
                    ? t('events.joinWaitlist')
                    : t('events.confirm')}
            </Button>
            {event.hasRsvp && !event.checkedIn ? (
              <Stack spacing={0.5}>
                <Button
                  variant="contained"
                  color="secondary"
                  startIcon={<HowToRegIcon />}
                  onClick={handleCheckIn}
                  disabled={checkIn.isPending || !checkInOpen || isCancelled}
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
            <Button
              variant="outlined"
              startIcon={<QrCodeScannerIcon />}
              onClick={() => setShowQr(true)}
            >
              {t('events.qrTitle')}
            </Button>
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

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <Button variant="outlined" startIcon={<CalendarMonthIcon />} onClick={handleDownloadCalendar}>
              {t('events.addToCalendar')}
            </Button>
            {canManage ? (
              <Button variant="outlined" onClick={() => setShowAttendees(true)}>
                {t('events.attendees')}
                {attendees.data ? ` (${attendees.data.length})` : ''}
              </Button>
            ) : null}
          </Stack>
        </Stack>
      </Paper>

      <Dialog open={showQr} onClose={() => setShowQr(false)} fullWidth maxWidth="sm">
        <DialogTitle>{t('events.qrTitle')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} alignItems="center" sx={{ mt: 1 }}>
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center' }}>
              {t('events.qrHint')}
            </Typography>
            <QrCode value={qrValue} label={t('events.qrCode', { code: event.checkInCode })} />
            <Divider sx={{ width: '100%' }} />
            <Typography variant="subtitle2" sx={{ alignSelf: 'flex-start' }}>
              {t('events.qrManual')}
            </Typography>
            <Stack direction="row" spacing={1} sx={{ width: '100%' }}>
              <TextField
                size="small"
                value={manualCode}
                onChange={(event) => setManualCode(event.target.value)}
                placeholder={event.checkInCode}
                sx={{ flex: 1 }}
              />
              <Button
                variant="contained"
                onClick={handleManualCheckIn}
                disabled={!manualCode.trim() || checkInWithCode.isPending}
              >
                {t('events.qrCheckIn')}
              </Button>
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowQr(false)}>{t('common.close')}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={showAttendees} onClose={() => setShowAttendees(false)} fullWidth maxWidth="md">
        <DialogTitle>
          {t('events.attendees')} — {t('events.attendeesCount', { count: attendees.data?.length ?? 0 })}
        </DialogTitle>
        <DialogContent>
          {attendees.isLoading ? <LoadingState minHeight={160} /> : null}
          {attendees.data && attendees.data.length === 0 ? (
            <Typography color="text.secondary">{t('common.empty')}</Typography>
          ) : null}
          {attendees.data && attendees.data.length > 0 ? (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{t('events.attendeeColumns.name')}</TableCell>
                  <TableCell>{t('events.attendeeColumns.email')}</TableCell>
                  <TableCell>{t('events.attendeeColumns.source')}</TableCell>
                  <TableCell>{t('events.attendeeColumns.status')}</TableCell>
                  <TableCell>{t('events.attendeeColumns.checkedInAt')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {attendees.data.map((attendee) => (
                  <TableRow key={attendee.id}>
                    <TableCell>{attendee.name}</TableCell>
                    <TableCell>{attendee.email ?? '—'}</TableCell>
                    <TableCell>{t(`events.attendeeSources.${attendee.source}`)}</TableCell>
                    <TableCell>{t(`events.attendeeStatuses.${attendee.status}`)}</TableCell>
                    <TableCell>
                      {attendee.checkedInAt ? formatDate(attendee.checkedInAt) : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowAttendees(false)}>{t('common.close')}</Button>
          <Button variant="contained" onClick={handleExportAttendees} disabled={!attendees.data?.length}>
            {t('events.exportCsv')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={confirmingCancellation}
        onClose={() => setConfirmingCancellation(false)}
        aria-labelledby="cancel-rsvp-title"
        aria-describedby="cancel-rsvp-description"
      >
        <DialogTitle id="cancel-rsvp-title">{t('events.cancelRsvpTitle')}</DialogTitle>
        <DialogContent>
          <Typography id="cancel-rsvp-description">{t('events.cancelRsvpBody')}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmingCancellation(false)}>{t('events.keepRsvp')}</Button>
          <Button
            color="error"
            onClick={() => {
              setConfirmingCancellation(false)
              handleCancelRsvp()
            }}
          >
            {t('events.confirmCancelRsvp')}
          </Button>
        </DialogActions>
      </Dialog>

      <FeedbackSnackbar
        open={Boolean(feedback)}
        message={feedback?.message ?? null}
        severity={feedback?.severity}
        actionLabel={feedback?.actionLabel}
        onAction={feedback?.onAction}
        onClose={() => setFeedback(null)}
      />
    </Box>
  )
}
