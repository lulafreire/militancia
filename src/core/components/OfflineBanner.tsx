import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import { Link as RouterLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useOnlineStatus } from '@/core/hooks/useOnlineStatus'

export function OfflineBanner() {
  const { t } = useTranslation()
  const isOnline = useOnlineStatus()

  if (isOnline) return null

  return (
    <Alert
      severity="warning"
      sx={{ mb: 2 }}
      action={
        <Button color="inherit" size="small" component={RouterLink} to="/offline">
          {t('common.seeMore')}
        </Button>
      }
    >
      {t('pwa.offlineTitle')} — {t('pwa.offlineBody')}
    </Alert>
  )
}
