import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import SystemUpdateAltIcon from '@mui/icons-material/SystemUpdateAlt'
import { useTranslation } from 'react-i18next'
import { useServiceWorkerUpdate } from '@/core/hooks/useServiceWorkerUpdate'

/**
 * Prompt de "nova versão disponível" (P1-09).
 * A atualização só acontece depois da confirmação do usuário.
 */
export function UpdatePrompt() {
  const { t } = useTranslation()
  const { needRefresh, update } = useServiceWorkerUpdate()

  if (!needRefresh) return null

  return (
    <Paper
      variant="outlined"
      role="status"
      sx={{ p: 2, mb: 2, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}
    >
      <SystemUpdateAltIcon color="primary" />
      <Box sx={{ flex: 1, minWidth: 200 }}>
        <Typography variant="subtitle2">{t('pwa.updateTitle')}</Typography>
        <Typography variant="body2" color="text.secondary">
          {t('pwa.updateBody')}
        </Typography>
      </Box>
      <Button size="small" variant="contained" onClick={update}>
        {t('pwa.updateNow')}
      </Button>
    </Paper>
  )
}
