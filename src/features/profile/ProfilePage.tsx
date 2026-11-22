import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Divider from '@mui/material/Divider'
import FormControlLabel from '@mui/material/FormControlLabel'
import LinearProgress from '@mui/material/LinearProgress'
import Paper from '@mui/material/Paper'
import Snackbar from '@mui/material/Snackbar'
import Stack from '@mui/material/Stack'
import Switch from '@mui/material/Switch'
import Typography from '@mui/material/Typography'
import EditIcon from '@mui/icons-material/Edit'
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { appConfig } from '@/core/config/appConfig'
import { PageHeader } from '@/core/components/PageHeader'
import { InitialsAvatar } from '@/core/components/InitialsAvatar'
import { EngagementChip } from '@/core/components/EngagementChip'
import { LoadingState } from '@/core/components/LoadingState'
import { ENGAGEMENT_POINTS, getEngagementLevel } from '@/core/services/engagementCalculator'
import { subscribeToPush } from '@/core/services/push.service'
import { useAuthStore } from '@/core/stores/auth.store'
import { useUiStore } from '@/core/stores/ui.store'
import { formatDate, formatNumber } from '@/core/utils/format'
import type { EngagementEventType } from '@/core/types/domain'
import { useEngagementHistory } from './hooks/useProfile'

const EVENT_LABELS: Record<EngagementEventType, string> = {
  'check-in': 'Check-in',
  rsvp: 'RSVP',
  post: 'Publicação',
  interaction: 'Interação',
  'no-show': 'Ausência',
}

export function ProfilePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const member = useAuthStore((state) => state.member)
  const themeMode = useUiStore((state) => state.themeMode)
  const toggleTheme = useUiStore((state) => state.toggleTheme)
  const history = useEngagementHistory()
  const [subscribing, setSubscribing] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  if (!member) return null

  const level = getEngagementLevel(member.engagementPoints)

  const handleNotifications = async () => {
    setSubscribing(true)
    try {
      const result = await subscribeToPush()
      if (result.subscribed) {
        setToast(
          result.reason === 'mock'
            ? `${t('profile.notificationsOn')} (simulado)`
            : t('profile.notificationsOn'),
        )
      } else if (result.reason === 'denied') {
        setToast('Permissão de notificações negada')
      } else {
        setToast('Notificações não suportadas neste dispositivo')
      }
    } catch {
      setToast(t('common.error'))
    } finally {
      setSubscribing(false)
    }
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
                {member.city} · {member.state}
              </Typography>
              <Stack direction="row" spacing={0.5} sx={{ mt: 1 }}>
                <Chip
                  size="small"
                  label={member.role}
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

          <Divider sx={{ my: 2 }} />

          <Stack spacing={1.5}>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
              <Button
                variant="outlined"
                startIcon={<EditIcon />}
                onClick={() => navigate('/onboarding')}
              >
                Editar perfil
              </Button>
              <Button
                variant="outlined"
                startIcon={<NotificationsActiveIcon />}
                onClick={() => void handleNotifications()}
                disabled={subscribing}
              >
                {t('profile.enableNotifications')}
              </Button>
            </Box>
            {appConfig.useMocks ? (
              <Typography variant="caption" color="text.secondary">
                Modo demonstração: o envio de push é simulado (backend necessário).
              </Typography>
            ) : null}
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
            <Typography variant="caption" color="text.secondary">
              Precisão no mapa: <strong>{t(`map.${member.mapPrecision}`)}</strong>
            </Typography>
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
            <EngagementChip points={member.engagementPoints} showPoints={false} />
          </Box>
          <LinearProgress
            variant="determinate"
            value={level.progressToNext}
            sx={{ mt: 2, height: 8, borderRadius: 999 }}
          />
          <Typography variant="caption" color="text.secondary">
            {level.nextLevel
              ? `${level.progressToNext}% até ${level.nextLevel.label} (${level.nextLevel.minPoints} pts)`
              : 'Nível máximo alcançado'}
          </Typography>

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
                    <Typography variant="body2">{EVENT_LABELS[event.type]}</Typography>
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

      <Snackbar
        open={Boolean(toast)}
        autoHideDuration={3500}
        onClose={() => setToast(null)}
        message={toast}
      />
    </Box>
  )
}
