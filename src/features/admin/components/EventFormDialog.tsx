import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import MenuItem from '@mui/material/MenuItem'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import { useTranslation } from 'react-i18next'
import { useGeocodeSearch } from '@/core/hooks/useGeocodeSearch'
import { INTEREST_AREAS } from '@/core/config/interestAreas'
import { eventFormSchema } from '@/core/schemas'
import type { Event, EventCategory, InterestArea } from '@/core/types/domain'
import { useCreateEvent, useUpdateEvent } from '@/features/events/hooks/useEvents'

const CATEGORIES: EventCategory[] = ['assembleia', 'panfletagem', 'formacao', 'ato', 'outro']

interface EventFormDialogProps {
  open: boolean
  /** Evento em edição (quando `open` for aberto para editar). */
  event?: Event | null
  onClose: () => void
  onSaved?: () => void
}

interface EventFormState {
  title: string
  description: string
  address: string
  city: string
  state: string
  lat: string
  lng: string
  startsAt: string
  endsAt: string
  capacity: string
  category: EventCategory
  timezone: string
  imageUrl: string
  recurrence: 'none' | 'weekly' | 'biweekly' | 'monthly'
  area: InterestArea | 'none'
}

/** Converte um ISO date-time para o formato aceito por `datetime-local`. */
function toLocalInput(iso?: string): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

function emptyForm(): EventFormState {
  const start = new Date(Date.now() + 24 * 60 * 60 * 1000)
  start.setMinutes(0, 0, 0)
  return {
    title: '',
    description: '',
    address: '',
    city: '',
    state: 'SP',
    lat: '',
    lng: '',
    startsAt: toLocalInput(start.toISOString()),
    endsAt: '',
    capacity: '50',
    category: 'assembleia',
    timezone: 'America/Sao_Paulo',
    imageUrl: '',
    recurrence: 'none',
    area: 'none',
  }
}

function formFromEvent(event: Event): EventFormState {
  return {
    title: event.title,
    description: event.description,
    address: event.address,
    city: event.city,
    state: event.state,
    lat: String(event.lat),
    lng: String(event.lng),
    startsAt: toLocalInput(event.startsAt),
    endsAt: toLocalInput(event.endsAt),
    capacity: String(event.capacity),
    category: event.category,
    timezone: event.timezone,
    imageUrl: event.imageUrl ?? '',
    recurrence: event.recurrence?.frequency ?? 'none',
    area: event.area ?? 'none',
  }
}

/** Formulário de criação/edição de evento (P1-02/P1-03). */
export function EventFormDialog({ open, event, onClose, onSaved }: EventFormDialogProps) {
  const { t } = useTranslation()
  const createEvent = useCreateEvent()
  const updateEvent = useUpdateEvent()
  const geocode = useGeocodeSearch()

  const [form, setForm] = useState<EventFormState>(emptyForm)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setForm(event ? formFromEvent(event) : emptyForm())
    setError(null)
    geocode.clear()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, event?.id])

  const update = <K extends keyof EventFormState>(key: K, value: EventFormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }))

  const handleSubmit = () => {
    const payload = {
      title: form.title,
      description: form.description,
      address: form.address,
      city: form.city,
      state: form.state.toUpperCase(),
      lat: Number(form.lat),
      lng: Number(form.lng),
      startsAt: new Date(form.startsAt).toISOString(),
      endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : undefined,
      capacity: Number(form.capacity),
      category: form.category,
      timezone: form.timezone,
      imageUrl: form.imageUrl.trim() || undefined,
      recurrence:
        form.recurrence === 'none'
          ? undefined
          : { frequency: form.recurrence as 'weekly' | 'biweekly' | 'monthly' },
      area: form.area === 'none' ? undefined : form.area,
    }

    const parsed = eventFormSchema.safeParse(payload)
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('common.error'))
      return
    }
    setError(null)

    const onSuccess = () => {
      onSaved?.()
      onClose()
    }

    if (event) {
      updateEvent.mutate(
        { eventId: event.id, ...payload },
        {
          onSuccess,
          onError: (mutationError) =>
            setError(mutationError instanceof Error ? mutationError.message : t('common.error')),
        },
      )
    } else {
      createEvent.mutate(payload, {
        onSuccess,
        onError: (mutationError) =>
          setError(mutationError instanceof Error ? mutationError.message : t('common.error')),
      })
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>{event ? t('events.editTitle') : t('events.createTitle')}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField
            label={t('events.form.title')}
            value={form.title}
            onChange={(inputEvent) => update('title', inputEvent.target.value)}
            required
          />
          <TextField
            label={t('events.form.description')}
            value={form.description}
            onChange={(inputEvent) => update('description', inputEvent.target.value)}
            multiline
            minRows={3}
            required
          />

          <TextField
            label={t('events.form.address')}
            value={form.address}
            onChange={(inputEvent) => update('address', inputEvent.target.value)}
            onKeyDown={(inputEvent) => {
              if (inputEvent.key === 'Enter') {
                inputEvent.preventDefault()
                void geocode.search(form.address)
              }
            }}
            helperText={t('map.searchAddress')}
            required
          />

          {geocode.results.length > 0 ? (
            <Stack spacing={0.5} aria-label={t('map.searchResults')}>
              {geocode.results.map((result) => (
                <Button
                  key={`${result.label}-${result.lat}-${result.lng}`}
                  variant="text"
                  size="small"
                  onClick={() => {
                    update('address', result.label)
                    update('lat', String(result.lat))
                    update('lng', String(result.lng))
                    geocode.clear()
                  }}
                  sx={{ justifyContent: 'flex-start', textAlign: 'left' }}
                >
                  {result.label}
                </Button>
              ))}
            </Stack>
          ) : null}

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label={t('events.form.city')}
              value={form.city}
              onChange={(inputEvent) => update('city', inputEvent.target.value)}
              sx={{ flex: 1 }}
              required
            />
            <TextField
              label={t('events.form.state')}
              value={form.state}
              onChange={(inputEvent) => update('state', inputEvent.target.value.toUpperCase().slice(0, 2))}
              sx={{ width: 120 }}
              required
            />
          </Stack>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Latitude"
              type="number"
              value={form.lat}
              onChange={(inputEvent) => update('lat', inputEvent.target.value)}
              sx={{ flex: 1 }}
              slotProps={{ htmlInput: { step: 'any' } }}
              required
            />
            <TextField
              label="Longitude"
              type="number"
              value={form.lng}
              onChange={(inputEvent) => update('lng', inputEvent.target.value)}
              sx={{ flex: 1 }}
              slotProps={{ htmlInput: { step: 'any' } }}
              required
            />
          </Stack>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label={t('events.form.startsAt')}
              type="datetime-local"
              value={form.startsAt}
              onChange={(inputEvent) => update('startsAt', inputEvent.target.value)}
              sx={{ flex: 1 }}
              slotProps={{ inputLabel: { shrink: true } }}
              required
            />
            <TextField
              label={t('events.form.endsAt')}
              type="datetime-local"
              value={form.endsAt}
              onChange={(inputEvent) => update('endsAt', inputEvent.target.value)}
              sx={{ flex: 1 }}
              slotProps={{ inputLabel: { shrink: true } }}
            />
          </Stack>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label={t('events.form.capacity')}
              type="number"
              value={form.capacity}
              onChange={(inputEvent) => update('capacity', inputEvent.target.value)}
              sx={{ width: 160 }}
              slotProps={{ htmlInput: { min: 1 } }}
              required
            />
            <TextField
              select
              label={t('events.form.category')}
              value={form.category}
              onChange={(inputEvent) => update('category', inputEvent.target.value as EventCategory)}
              sx={{ flex: 1 }}
            >
              {CATEGORIES.map((category) => (
                <MenuItem key={category} value={category}>
                  {t(`events.categories.${category}`)}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label={t('events.form.recurrence')}
              value={form.recurrence}
              onChange={(inputEvent) =>
                update('recurrence', inputEvent.target.value as EventFormState['recurrence'])
              }
              sx={{ flex: 1 }}
            >
              <MenuItem value="none">{t('events.form.recurrenceNone')}</MenuItem>
              <MenuItem value="weekly">{t('events.recurrenceFrequencies.weekly')}</MenuItem>
              <MenuItem value="biweekly">{t('events.recurrenceFrequencies.biweekly')}</MenuItem>
              <MenuItem value="monthly">{t('events.recurrenceFrequencies.monthly')}</MenuItem>
            </TextField>
          </Stack>

          {/* F2 — área temática: dispara notificações a interessados e vizinhos (200 km). */}
          <TextField
            select
            label={t('events.form.area')}
            value={form.area}
            onChange={(inputEvent) => update('area', inputEvent.target.value as InterestArea | 'none')}
            helperText={t('events.form.areaHelp')}
          >
            <MenuItem value="none">{t('events.form.areaNone')}</MenuItem>
            {INTEREST_AREAS.map((area) => (
              <MenuItem key={area} value={area}>
                {t(`interests.${area}`)}
              </MenuItem>
            ))}
          </TextField>

          <TextField
            label={t('events.form.imageUrl')}
            value={form.imageUrl}
            onChange={(inputEvent) => update('imageUrl', inputEvent.target.value)}
          />

          {error ? <Alert severity="error">{error}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button
          variant="contained"
          onClick={handleSubmit}
          disabled={createEvent.isPending || updateEvent.isPending}
        >
          {t('common.save')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
