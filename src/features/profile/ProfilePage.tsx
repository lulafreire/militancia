import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import FormControlLabel from '@mui/material/FormControlLabel'
import LinearProgress from '@mui/material/LinearProgress'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Switch from '@mui/material/Switch'
import IconButton from '@mui/material/IconButton'
import TextField from '@mui/material/TextField'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import EditIcon from '@mui/icons-material/Edit'
import FacebookIcon from '@mui/icons-material/Facebook'
import InstagramIcon from '@mui/icons-material/Instagram'
import LinkedInIcon from '@mui/icons-material/LinkedIn'
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive'
import NotificationsOffIcon from '@mui/icons-material/NotificationsOff'
import XIcon from '@mui/icons-material/X'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/core/components/PageHeader'
import { InitialsAvatar } from '@/core/components/InitialsAvatar'
import { EngagementChip } from '@/core/components/EngagementChip'
import { LoadingState } from '@/core/components/LoadingState'
import { FeedbackSnackbar } from '@/core/components/FeedbackSnackbar'
import { ENGAGEMENT_POINTS, getEngagementLevel } from '@/core/services/engagementCalculator'
import { subscribeToPush, unsubscribeFromPush } from '@/core/services/push.service'
import { useAuthStore } from '@/core/stores/auth.store'
import { useUiStore } from '@/core/stores/ui.store'
import { formatDate, formatNumber } from '@/core/utils/format'
import type { EngagementEventType, MapPrecision } from '@/core/types/domain'
import {
  useEngagementHistory,
  useNotificationPreferences,
  useSetNotificationPreferences,
  useUpdateProfile,
} from './hooks/useProfile'
import { AvatarSection } from './components/AvatarSection'
import { PasswordSection } from './components/PasswordSection'
import { PrivacySection } from './components/PrivacySection'

const PRECISIONS: MapPrecision[] = ['exact', 'approx', 'district']

export function ProfilePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const member = useAuthStore((state) => state.member)
  const isAdmin = member?.role === 'admin'
  const themeMode = useUiStore((state) => state.themeMode)
  const toggleTheme = useUiStore((state) => state.toggleTheme)
  const history = useEngagementHistory()
  const notifications = useNotificationPreferences()
  const setNotifications = useSetNotificationPreferences()
  const updateProfile = useUpdateProfile()
  const [subscribing, setSubscribing] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [precision, setPrecision] = useState<MapPrecision | ''>('')

  if (!member) return null

  const level = getEngagementLevel(member.engagementPoints)
  const pushEnabled = notifications.data?.pushEnabled ?? false

  // F1 — ícones clicáveis das redes sociais informadas no perfil.
  const socialIcons = [
    { rede: 'instagram', url: member.socialLinks?.instagram, icone: <InstagramIcon />, rotulo: 'Instagram' },
    { rede: 'facebook', url: member.socialLinks?.facebook, icone: <FacebookIcon />, rotulo: 'Facebook' },
    { rede: 'x', url: member.socialLinks?.x, icone: <XIcon />, rotulo: 'X (Twitter)' },
    { rede: 'linkedin', url: member.socialLinks?.linkedin, icone: <LinkedInIcon />, rotulo: 'LinkedIn' },
  ].filter(
    (item): item is { rede: string; url: string; icone: React.ReactElement; rotulo: string } =>
      typeof item.url === 'string' && item.url.length > 0,
  )

  const handleNotifications = async () => {
    setSubscribing(true)
    try {
      if (pushEnabled) {
        await unsubscribeFromPush()
        setNotifications.mutate(false, {
          onSuccess: () => setToast(t('profile.notificationsOff')),
          onError: () => setToast(t('common.error')),
        })
        return
      }

      const result = await subscribeToPush()
      if (result.subscribed) {
        setNotifications.mutate(true, {
          onSuccess: () =>
            setToast(
              result.reason === 'mock'
                ? t('profile.notificationsMock')
                : t('profile.notificationsOn'),
            ),
          onError: () => setToast(t('common.error')),
        })
      } else if (result.reason === 'denied') {
        setToast(t('profile.notificationsDenied'))
      } else {
        setToast(t('profile.notificationsUnsupported'))
      }
    } catch {
      setToast(t('common.error'))
    } finally {
      setSubscribing(false)
    }
  }

  const handlePrecisionChange = (value: MapPrecision) => {
    setPrecision(value)
    updateProfile.mutate(
      {
        memberId: member.id,
        input: {
          name: member.name,
          bio: member.bio,
          avatarUrl: member.avatarUrl,
          city: member.city,
          state: member.state,
          lat: member.lat,
          lng: member.lng,
          mapPrecision: value,
        },
      },
      {
        onSuccess: () => setToast(t('common.saveChanges')),
        onError: (error) => setToast(error instanceof Error ? error.message : t('common.error')),
      },
    )
  }

  return (
    <Box>
      <PageHeader title={t('profile.title')} />

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
          gap: 2,
        }}
      >
        <Paper variant="outlined" sx={{ p: 3 }}>
          <Stack direction="row" spacing={2} alignItems="center">
            <InitialsAvatar name={member.name} avatarUrl={member.avatarUrl} size={72} />
            <Box>
              <Typography variant="h6">{member.name}</Typography>
              <Typography variant="body2" color="text.secondary">
                {member.city} · {member.state} ·{' '}
                {t('profile.memberSince', {
                  date: formatDate(member.joinedAt),
                })}
              </Typography>
              <Stack direction="row" spacing={0.5} sx={{ mt: 1 }}>
                <Chip
                  size="small"
                  label={t(`directory.roles.${member.role}`)}
                  color={member.role === 'militante' ? 'default' : 'primary'}
                  variant={member.role === 'militante' ? 'outlined' : 'filled'}
                />
                <EngagementChip points={member.engagementPoints} />
              </Stack>
            </Box>
          </Stack>

          {member.bio ? (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              {member.bio}
            </Typography>
          ) : null}

          {/* F2 — áreas de interesse do militante. */}
          {member.interests && member.interests.length > 0 ? (
            <Stack direction="row" spacing={0.75} flexWrap="wrap" gap={0.75} sx={{ mt: 2 }}>
              {member.interests.map((area) => (
                <Chip key={area} size="small" variant="outlined" label={t(`interests.${area}`)} />
              ))}
            </Stack>
          ) : null}

          {/* F1 — redes sociais clicáveis (Instagram, Facebook, X e LinkedIn). */}
          {socialIcons.length > 0 ? (
            <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
              {socialIcons.map(({ rede, url, icone, rotulo }) => (
                <Tooltip key={rede} title={rotulo}>
                  <a href={url} target="_blank" rel="noopener noreferrer" aria-label={rotulo}>
                    <IconButton size="small">{icone}</IconButton>
                  </a>
                </Tooltip>
              ))}
            </Stack>
          ) : null}

          <Divider sx={{ my: 2 }} />

          <Stack spacing={1.5}>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
              <Button
                variant="outlined"
                startIcon={<EditIcon />}
                onClick={() => navigate('/onboarding')}
              >
                {t('profile.editProfile')}
              </Button>
              <Button
                variant="outlined"
                color={pushEnabled ? 'inherit' : 'primary'}
                startIcon={
                  pushEnabled ? <NotificationsOffIcon /> : <NotificationsActiveIcon />
                }
                onClick={() => void handleNotifications()}
                disabled={subscribing}
                aria-pressed={pushEnabled}
              >
                {pushEnabled
                  ? t('profile.disableNotifications')
                  : t('profile.enableNotifications')}
              </Button>
            </Box>

            <FormControlLabel
              control={
                <Switch
                  checked={themeMode === 'dark'}
                  onChange={toggleTheme}
                  aria-label={t('profile.theme')}
                />
              }
              label={t('profile.theme')}
            />

            <Box>
              <Typography variant="subtitle2">{t('profile.mapPrecision')}</Typography>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
                {t('profile.mapPrecisionHint')}
              </Typography>
              <TextField
                select
                size="small"
                label={t('profile.changeMapPrecision')}
                value={precision || member.mapPrecision}
                onChange={(event) => handlePrecisionChange(event.target.value as MapPrecision)}
                sx={{ minWidth: 200 }}
              >
                {PRECISIONS.map((option) => (
                  <MenuItem key={option} value={option}>
                    {t(`map.${option}`)}
                  </MenuItem>
                ))}
              </TextField>
            </Box>

            <Divider />

            <AvatarSection
              memberId={member.id}
              name={member.name}
              avatarUrl={member.avatarUrl}
            />

            <Divider />

            <PasswordSection />

            <Divider />

            <PrivacySection />
          </Stack>
        </Paper>

        <Paper variant="outlined" sx={{ p: 3 }}>
          <Typography variant="subtitle1" fontWeight={700}>
            {t('profile.engagement')}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mt: 1 }}>
            <Typography variant="h4" color={level.color}>
              {formatNumber(member.engagementPoints)}
            </Typography>
            {/* E4 — níveis (bronze/prata/ouro) e progresso: visíveis apenas ao admin. */}
            {isAdmin ? <EngagementChip points={member.engagementPoints} showPoints={false} /> : null}
          </Box>
          {isAdmin ? (
            <>
              <LinearProgress
                variant="determinate"
                value={level.progressToNext}
                aria-label={
                  level.nextLevel
                    ? t('profile.engagementProgress', {
                        level: level.nextLevel.label,
                        percentage: level.progressToNext,
                      })
                    : t('profile.maxLevelProgress')
                }
                aria-valuetext={
                  level.nextLevel
                    ? t('profile.pointsToNext', {
                        percentage: level.progressToNext,
                        level: level.nextLevel.label,
                        points: level.nextLevel.minPoints,
                      })
                    : t('profile.maxLevelProgress')
                }
                sx={{ mt: 2, height: 8, borderRadius: 999 }}
              />
              <Typography variant="caption" color="text.secondary">
                {level.nextLevel
                  ? t('profile.pointsToNext', {
                      percentage: level.progressToNext,
                      level: level.nextLevel.label,
                      points: level.nextLevel.minPoints,
                    })
                  : t('profile.maxLevelProgress')}
              </Typography>
            </>
          ) : null}

          <Divider sx={{ my: 2 }} />

          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            {t('profile.history')}
          </Typography>
          {history.isLoading ? <LoadingState minHeight={120} /> : null}
          {history.data ? (
            history.data.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                {t('common.empty')}
              </Typography>
            ) : (
              <Stack spacing={1}>
                {history.data.slice(0, 10).map((event) => (
                  <Box
                    key={event.id}
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 2,
                    }}
                  >
                    <Typography variant="body2">
                      {t(`profile.engagementEvents.${event.type as EngagementEventType}`)}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {formatDate(event.occurredAt)}
                    </Typography>
                    <Typography
                      variant="body2"
                      fontWeight={700}
                      color={ENGAGEMENT_POINTS[event.type] >= 0 ? 'success.main' : 'error.main'}
                    >
                      {ENGAGEMENT_POINTS[event.type] >= 0 ? '+' : ''}
                      {ENGAGEMENT_POINTS[event.type] * (event.quantity ?? 1)}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            )
          ) : null}
          {history.isError ? <Alert severity="error">{t('common.error')}</Alert> : null}
        </Paper>
      </Box>

      <FeedbackSnackbar
        open={Boolean(toast)}
        message={toast}
        severity="success"
        onClose={() => setToast(null)}
      />
    </Box>
  )
}
