import { useEffect, useState, type FormEvent } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Container from '@mui/material/Container'
import FormControlLabel from '@mui/material/FormControlLabel'
import LinearProgress from '@mui/material/LinearProgress'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth'
import PlaceIcon from '@mui/icons-material/Place'
import { Link as RouterLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { appConfig } from '@/core/config/appConfig'
import { publicRsvpFormSchema } from '@/core/schemas'
import {
  applyPageMeta,
  buildPublicEventCanonicalUrl,
  resetPageMeta,
} from '@/core/services/seo.service'
import { formatDateTime, percent } from '@/core/utils/format'
import { LoadingState } from '@/core/components/LoadingState'
import { ErrorState } from '@/core/components/ErrorState'
import { useUnsavedChanges } from '@/core/hooks/useUnsavedChanges'
import { useCreatePublicRsvp, usePublicEvent } from './hooks/useEvents'

interface PublicRsvpPageProps {
  publicToken?: string
}

// Página pública de RSVP: acessível sem login, via link compartilhado.
export function PublicRsvpPage({ publicToken }: PublicRsvpPageProps) {
  const { t } = useTranslation()
  const eventQuery = usePublicEvent(publicToken)
  const createRsvp = useCreatePublicRsvp(publicToken)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmedName, setConfirmedName] = useState<string | null>(null)
  const isDirty = !confirmedName && Boolean(name.trim() || email.trim() || phone.trim() || consent)

  useUnsavedChanges(isDirty)

  // SEO e preview de redes sociais (P1-08).
  useEffect(() => {
    if (!eventQuery.data || !publicToken) {
      resetPageMeta()
      return
    }
    const event = eventQuery.data
    applyPageMeta({
      title: `${event.title} — ${appConfig.partyName}`,
      description: event.description.slice(0, 200),
      url: buildPublicEventCanonicalUrl(publicToken),
      image: event.imageUrl ? new URL(event.imageUrl, window.location.origin).toString() : undefined,
      type: 'article',
    })
    return () => resetPageMeta()
  }, [eventQuery.data, publicToken])

  const renderHeader = (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 3 }}>
      <Box
        component="img"
        src={appConfig.logoUrl}
        alt=""
        sx={{ width: 40, height: 40, borderRadius: '10px' }}
      />
      <Box>
        <Typography variant="subtitle1" fontWeight={700} lineHeight={1.2}>
          {t('app.name')}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {appConfig.partyName}
        </Typography>
      </Box>
    </Box>
  )

  if (eventQuery.isLoading) {
    return (
      <Container maxWidth="sm" sx={{ py: 4 }}>
        {renderHeader}
        <LoadingState variant="detail" />
      </Container>
    )
  }

  if (eventQuery.isError || !eventQuery.data) {
    return (
      <Container maxWidth="sm" sx={{ py: 4 }}>
        {renderHeader}
        <ErrorState message={t('errors.notFound')} />
        <Button component={RouterLink} to="/login" sx={{ mt: 2 }}>
          {t('errors.backHome')}
        </Button>
      </Container>
    )
  }

  const event = eventQuery.data
  const filled = percent(event.rsvpCount, event.capacity)
  const isFull = event.rsvpCount >= event.capacity

  const handleSubmit = (submitEvent: FormEvent) => {
    submitEvent.preventDefault()
    const parsed = publicRsvpFormSchema.safeParse({
      name,
      email,
      phone: phone.trim() ? phone : undefined,
      consent,
    })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('common.error'))
      return
    }
    setError(null)
    createRsvp.mutate(parsed.data, {
      onSuccess: () => setConfirmedName(parsed.data.name),
      onError: (mutationError) =>
        setError(mutationError instanceof Error ? mutationError.message : t('common.error')),
    })
  }

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', py: 4 }}>
      <Container maxWidth="sm">
        {renderHeader}

        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, mb: 2 }}>
          <Stack spacing={1.5}>
            <Typography variant="h5" component="h1">
              {event.title}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {event.description}
            </Typography>
            <Typography variant="body2" sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              <CalendarMonthIcon fontSize="small" /> {formatDateTime(event.startsAt)}
            </Typography>
            <Typography variant="body2" sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
              <PlaceIcon fontSize="small" /> {event.address} — {event.city}/{event.state}
            </Typography>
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
            </Box>
          </Stack>
        </Paper>

        {confirmedName ? (
          <Paper variant="outlined" sx={{ p: 3, textAlign: 'center' }}>
            <CheckCircleIcon color="success" sx={{ fontSize: 56 }} />
            <Typography variant="h6" sx={{ mt: 1 }}>
              {t('events.confirmed')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {t('events.publicRsvpConfirmation', {
                name: confirmedName,
                event: event.title,
              })}
            </Typography>
          </Paper>
        ) : (
          <Paper
            component="form"
            noValidate
            variant="outlined"
            onSubmit={handleSubmit}
            sx={{ p: { xs: 2, sm: 3 } }}
          >
            <Typography variant="subtitle1" fontWeight={700} sx={{ mb: 2 }}>
              {t('events.confirm')}
            </Typography>
            <Stack spacing={2}>
              {isFull ? <Alert severity="warning">{t('events.full')}</Alert> : null}
              <TextField
                label={t('onboarding.name')}
                value={name}
                onChange={(inputEvent) => setName(inputEvent.target.value)}
                required
              />
              <TextField
                label={t('auth.email')}
                type="email"
                value={email}
                onChange={(inputEvent) => setEmail(inputEvent.target.value)}
                required
              />
              <TextField
                label={t('events.phone')}
                value={phone}
                onChange={(inputEvent) => setPhone(inputEvent.target.value)}
              />
              <FormControlLabel
                control={
                  <Checkbox
                    checked={consent}
                    onChange={(inputEvent) => setConsent(inputEvent.target.checked)}
                    size="small"
                  />
                }
                label={
                  <Typography variant="body2" color="text.secondary">
                    {t('events.consent')}{' '}
                    <Typography
                      component={RouterLink}
                      to="/privacidade"
                      target="_blank"
                      rel="noreferrer"
                      variant="body2"
                      color="primary"
                      sx={{ textDecoration: 'none', fontWeight: 700 }}
                    >
                      {t('events.privacyPolicy')}
                    </Typography>
                  </Typography>
                }
              />
              {error ? <Alert severity="error">{error}</Alert> : null}
              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={createRsvp.isPending || isFull}
              >
                {createRsvp.isPending ? t('common.loading') : t('events.confirm')}
              </Button>
            </Stack>
          </Paper>
        )}

        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 3 }}>
          {appConfig.partyName} · {appConfig.officialLinks.site}
        </Typography>
      </Container>
    </Box>
  )
}
