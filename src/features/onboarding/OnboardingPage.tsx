import { useRef, useState, type FormEvent } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import Chip from '@mui/material/Chip'
import DialogTitle from '@mui/material/DialogTitle'
import FormControl from '@mui/material/FormControl'
import FormControlLabel from '@mui/material/FormControlLabel'
import FormLabel from '@mui/material/FormLabel'
import Paper from '@mui/material/Paper'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import InputAdornment from '@mui/material/InputAdornment'
import MyLocationIcon from '@mui/icons-material/MyLocation'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useGeocodeSearch } from '@/core/hooks/useGeocodeSearch'
import { INTEREST_AREAS } from '@/core/config/interestAreas'
import { extrairHandle, montarUrlSocial } from '@/core/utils/social'
import type { InterestArea } from '@/core/types/domain'
import { reverseGeocode } from '@/core/services/geocoding.service'
import { useUnsavedChanges } from '@/core/hooks/useUnsavedChanges'
import { onboardingSchema } from '@/core/schemas'
import { useAuthStore } from '@/core/stores/auth.store'
import type { MapPrecision } from '@/core/types/domain'
import { MiniMap } from '@/features/map/components/MiniMap'
import { useUpdateProfile } from '@/features/profile/hooks/useProfile'
import { PageHeader } from '@/core/components/PageHeader'

export function OnboardingPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const member = useAuthStore((state) => state.member)
  const updateMember = useAuthStore((state) => state.updateMember)
  const updateProfileMutation = useUpdateProfile()

  const [name, setName] = useState(member?.name ?? '')
  const [bio, setBio] = useState(member?.bio ?? '')
  const [avatarUrl, setAvatarUrl] = useState(member?.avatarUrl ?? '')
  const [city, setCity] = useState(member?.city ?? '')
  const [state, setState] = useState(member?.state ?? '')
  const [lat, setLat] = useState(member?.lat ?? -15.79)
  const [lng, setLng] = useState(member?.lng ?? -47.88)
  const [precision, setPrecision] = useState<MapPrecision>(member?.mapPrecision ?? 'district')
  const [addressLabel, setAddressLabel] = useState('')
  const [instagramHandle, setInstagramHandle] = useState(extrairHandle(member?.socialLinks?.instagram, 'instagram'))
  const [facebookHandle, setFacebookHandle] = useState(extrairHandle(member?.socialLinks?.facebook, 'facebook'))
  const [xHandle, setXHandle] = useState(extrairHandle(member?.socialLinks?.x, 'x'))
  const [linkedinHandle, setLinkedinHandle] = useState(extrairHandle(member?.socialLinks?.linkedin, 'linkedin'))
  const [interests, setInterests] = useState<InterestArea[]>(member?.interests ?? [])
  const [error, setError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)
  const [confirmingDiscard, setConfirmingDiscard] = useState(false)
  const geocode = useGeocodeSearch()
  const initialValues = useRef({
    name: member?.name ?? '',
    bio: member?.bio ?? '',
    avatarUrl: member?.avatarUrl ?? '',
    city: member?.city ?? '',
    state: member?.state ?? '',
    lat: member?.lat ?? -15.79,
    lng: member?.lng ?? -47.88,
    precision: member?.mapPrecision ?? ('district' as MapPrecision),
  })
  const isDirty =
    name !== initialValues.current.name ||
    bio !== initialValues.current.bio ||
    avatarUrl !== initialValues.current.avatarUrl ||
    city !== initialValues.current.city ||
    state !== initialValues.current.state ||
    lat !== initialValues.current.lat ||
    lng !== initialValues.current.lng ||
    precision !== initialValues.current.precision

  useUnsavedChanges(isDirty)

  if (!member) return null

  const handleLocate = () => {
    if (!navigator.geolocation) {
      setError(t('map.locationUnsupported'))
      return
    }

    setError(null)
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude
        const lng = position.coords.longitude
        setLat(lat)
        setLng(lng)
        // E6 — preenche o endereço automaticamente (geocodificação reversa):
        // best-effort — se falhar, o usuário digita o endereço normalmente.
        reverseGeocode(lat, lng)
          .then((label) => setAddressLabel(label))
          .catch(() => undefined)
          .finally(() => setLocating(false))
      },
      (locationError) => {
        setError(
          locationError.code === locationError.PERMISSION_DENIED
            ? t('map.locationDenied')
            : locationError.code === locationError.TIMEOUT
              ? t('map.locationTimeout')
              : t('map.locationFailed'),
        )
        setLocating(false)
      },
      { timeout: 10_000 },
    )
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    const parsed = onboardingSchema.safeParse({
      name,
      bio: bio.trim() ? bio : undefined,
      avatarUrl: avatarUrl.trim() ? avatarUrl.trim() : undefined,
      city,
      state: state.toUpperCase(),
      addressLabel: addressLabel || undefined,
      lat,
      lng,
      mapPrecision: precision,
      socialLinks: {
          instagram: montarUrlSocial('instagram', instagramHandle) || undefined,
          facebook: montarUrlSocial('facebook', facebookHandle) || undefined,
          x: montarUrlSocial('x', xHandle) || undefined,
          linkedin: montarUrlSocial('linkedin', linkedinHandle) || undefined,
      },
      interests,
    })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('common.error'))
      return
    }

    setError(null)
    updateProfileMutation.mutate(
      { memberId: member.id, input: parsed.data },
      {
        onSuccess: (updated) => {
          updateMember(updated)
          navigate('/feed', { replace: true })
        },
        onError: () => setError(t('common.error')),
      },
    )
  }

  return (
    <Box sx={{ maxWidth: 760 }}>
      <PageHeader title={t('onboarding.title')} subtitle={t('onboarding.subtitle')} />
      <Paper
        component="form"
        noValidate
        onSubmit={handleSubmit}
        variant="outlined"
        sx={{ p: { xs: 2, sm: 3 } }}
      >
        <Stack spacing={2.5}>
          <TextField
            label={t('onboarding.name')}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
          <TextField
            label={t('onboarding.bio')}
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            multiline
            minRows={2}
            inputProps={{ maxLength: 280 }}
            helperText={`${bio.length}/280`}
          />
          <TextField
            label={t('onboarding.avatar')}
            value={avatarUrl}
            onChange={(event) => setAvatarUrl(event.target.value)}
            placeholder="https://…"
          />
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 2 }}>
            <TextField
              label={t('onboarding.city')}
              value={city}
              onChange={(event) => setCity(event.target.value)}
              required
            />
            <TextField
              label={t('onboarding.state')}
              value={state}
              onChange={(event) => setState(event.target.value.toUpperCase().slice(0, 2))}
              required
            />
          </Box>

          <Box>
            <Stack spacing={1}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <TextField
                  label={t('onboarding.address')}
                  value={geocode.query}
                  onChange={(event) => geocode.setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      // Viés: busca primeiro na região do ponto atual — sem isso,
                      // ruas de cidades do interior não aparecem no provedor.
                      void geocode.search(undefined, { bias: { lat, lng } })
                    }
                  }}
                  sx={{ flex: 1 }}
                />
                <Button
                  type="button"
                  variant="outlined"
                  onClick={() => void geocode.search(undefined, { bias: { lat, lng } })}
                  disabled={geocode.isSearching || geocode.query.trim().length < 3}
                >
                  {t('map.search')}
                </Button>
              </Stack>
              {geocode.error ? (
                <Alert
                  severity="error"
                  action={
                    <Button
                      type="button"
                      color="inherit"
                      size="small"
                      onClick={() => void geocode.search()}
                    >
                      {t('common.retry')}
                    </Button>
                  }
                >
                  {geocode.error}
                </Alert>
              ) : null}
              {geocode.results.map((result) => (
                <Button
                  type="button"
                  key={`${result.label}-${result.lat}-${result.lng}`}
                  variant="text"
                  onClick={() => {
                    setLat(result.lat)
                    setLng(result.lng)
                    setAddressLabel(result.label)
                    // Preenche cidade/UF a partir do endereço escolhido: evita
                    // cadastro com ponto certo e cidade errada (ou faltando).
                    if (result.city) setCity(result.city)
                    if (result.state) setState(result.state)
                    geocode.clear()
                  }}
                  sx={{ justifyContent: 'flex-start', textAlign: 'left' }}
                >
                  {result.label}
                </Button>
              ))}
            </Stack>
          </Box>

          <Box>
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                mb: 1,
              }}
            >
              <Typography variant="subtitle2">{t('onboarding.location')}</Typography>
              <Button
                type="button"
                size="small"
                startIcon={<MyLocationIcon />}
                onClick={handleLocate}
                disabled={locating}
              >
                {t('map.locate')}
              </Button>
            </Box>
            <MiniMap
              lat={lat}
              lng={lng}
              onChange={(nextLat, nextLng) => {
                setLat(nextLat)
                setLng(nextLng)
              }}
            />
            <Typography variant="caption" color="text.secondary">
              {addressLabel || `${lat.toFixed(5)}, ${lng.toFixed(5)}`}
            </Typography>
          </Box>

          <FormControl>
            <FormLabel>{t('onboarding.precision')}</FormLabel>
            <RadioGroup
              row
              value={precision}
              onChange={(event) => setPrecision(event.target.value as MapPrecision)}
            >
              <FormControlLabel value="exact" control={<Radio />} label={t('map.exact')} />
              <FormControlLabel value="approx" control={<Radio />} label={t('map.approx')} />
              <FormControlLabel value="district" control={<Radio />} label={t('map.district')} />
            </RadioGroup>
            <Typography variant="caption" color="text.secondary">
              {t('onboarding.precisionHelp')}
            </Typography>
          </FormControl>

          {/* F1 — redes sociais (opcional). */}
          <Stack spacing={1.5}>
            <Typography variant="subtitle2">{t('onboarding.social')}</Typography>
            <TextField
              label={t('onboarding.instagram')}
              value={instagramHandle}
              onChange={(event) => setInstagramHandle(event.target.value)}
              size="small"
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">instagram.com/</InputAdornment>
                  ),
                },
              }}
            />
            <TextField
              label={t('onboarding.facebook')}
              value={facebookHandle}
              onChange={(event) => setFacebookHandle(event.target.value)}
              size="small"
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">facebook.com/</InputAdornment>
                  ),
                },
              }}
            />
            <TextField
              label={t('onboarding.x')}
              value={xHandle}
              onChange={(event) => setXHandle(event.target.value)}
              size="small"
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">x.com/</InputAdornment>
                  ),
                },
              }}
            />
            <TextField
              label={t('onboarding.linkedin')}
              value={linkedinHandle}
              onChange={(event) => setLinkedinHandle(event.target.value)}
              size="small"
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">linkedin.com/in/</InputAdornment>
                  ),
                },
              }}
            />
          </Stack>

          {/* F2 — áreas de interesse: o militante é notificado de eventos na área. */}
          <Stack spacing={1}>
            <Typography variant="subtitle2">{t('onboarding.interests')}</Typography>
            <Typography variant="caption" color="text.secondary">
              {t('onboarding.interestsHelp')}
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              {INTEREST_AREAS.map((area) => {
                const selecionada = interests.includes(area)
                return (
                  <Chip
                    key={area}
                    label={t(`interests.${area}`)}
                    color={selecionada ? 'primary' : 'default'}
                    variant={selecionada ? 'filled' : 'outlined'}
                    onClick={() =>
                      setInterests((atual) =>
                        atual.includes(area)
                          ? atual.filter((item) => item !== area)
                          : [...atual, area],
                      )
                    }
                    sx={{ cursor: 'pointer' }}
                  />
                )
              })}
            </Box>
          </Stack>

          {error ? <Alert severity="error">{error}</Alert> : null}

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
            <Button
              type="submit"
              variant="contained"
              size="large"
              disabled={updateProfileMutation.isPending}
            >
              {updateProfileMutation.isPending ? t('common.loading') : t('onboarding.finish')}
            </Button>
            <Button
              type="button"
              color="inherit"
              size="large"
              onClick={() => {
                if (isDirty) setConfirmingDiscard(true)
                else navigate('/feed')
              }}
            >
              {t('common.discardChanges')}
            </Button>
          </Stack>
        </Stack>
      </Paper>

      <Dialog
        open={confirmingDiscard}
        onClose={() => setConfirmingDiscard(false)}
        aria-labelledby="discard-onboarding-title"
        aria-describedby="discard-onboarding-description"
      >
        <DialogTitle id="discard-onboarding-title">{t('common.discardTitle')}</DialogTitle>
        <DialogContent>
          <Typography id="discard-onboarding-description">
            {t('common.discardDescription')}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirmingDiscard(false)}>{t('common.keepEditing')}</Button>
          <Button
            color="error"
            onClick={() => {
              setConfirmingDiscard(false)
              navigate('/feed')
            }}
          >
            {t('common.discardChanges')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
