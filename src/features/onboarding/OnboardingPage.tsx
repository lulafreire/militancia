import { useEffect, useState, type FormEvent } from 'react'
import Alert from '@mui/material/Alert'
import Autocomplete from '@mui/material/Autocomplete'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import FormControl from '@mui/material/FormControl'
import FormControlLabel from '@mui/material/FormControlLabel'
import FormLabel from '@mui/material/FormLabel'
import Paper from '@mui/material/Paper'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import MyLocationIcon from '@mui/icons-material/MyLocation'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useDebouncedValue } from '@/core/hooks/useDebouncedValue'
import { onboardingSchema } from '@/core/schemas'
import { searchAddress } from '@/core/services/geocoding.service'
import { useAuthStore } from '@/core/stores/auth.store'
import type { GeocodingResult, MapPrecision } from '@/core/types/domain'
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
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<GeocodingResult[]>([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [locating, setLocating] = useState(false)

  const debouncedQuery = useDebouncedValue(query, 400)

  useEffect(() => {
    let active = true
    if (debouncedQuery.trim().length < 3) {
      setOptions([])
      return
    }
    setSearching(true)
    searchAddress(debouncedQuery)
      .then((results) => {
        if (active) setOptions(results)
      })
      .catch(() => {
        if (active) setOptions([])
      })
      .finally(() => {
        if (active) setSearching(false)
      })
    return () => {
      active = false
    }
  }, [debouncedQuery])

  if (!member) return null

  const handleLocate = () => {
    if (!navigator.geolocation) return
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLat(position.coords.latitude)
        setLng(position.coords.longitude)
        setLocating(false)
      },
      () => {
        setLocating(false)
        setError('Não foi possível obter sua localização. Selecione no mapa.')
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
            <Autocomplete
              options={options}
              loading={searching}
              filterOptions={(items) => items}
              getOptionLabel={(option) => option.label}
              inputValue={query}
              onInputChange={(_event, value) => setQuery(value)}
              onChange={(_event, value) => {
                if (!value) return
                setLat(value.lat)
                setLng(value.lng)
                setAddressLabel(value.label)
              }}
              noOptionsText={t('common.empty')}
              renderInput={(params) => <TextField {...params} label={t('onboarding.address')} />}
            />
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

          {error ? <Alert severity="error">{error}</Alert> : null}

          <Button
            type="submit"
            variant="contained"
            size="large"
            disabled={updateProfileMutation.isPending}
          >
            {updateProfileMutation.isPending ? t('common.loading') : t('onboarding.finish')}
          </Button>
        </Stack>
      </Paper>
    </Box>
  )
}
