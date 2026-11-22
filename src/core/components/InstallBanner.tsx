import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import InstallMobileIcon from '@mui/icons-material/InstallMobile'
import { useTranslation } from 'react-i18next'
import { useInstallPrompt } from '@/core/hooks/useInstallPrompt'

// Banner de instalação do PWA (aparece quando o navegador dispara beforeinstallprompt).
export function InstallBanner() {
  const { t } = useTranslation()
  const { canInstall, promptInstall, dismiss } = useInstallPrompt()

  if (!canInstall) return null

  return (
    <Paper
      variant="outlined"
      sx={{ p: 2, mb: 2, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}
    >
      <InstallMobileIcon color="primary" />
      <Box sx={{ flex: 1, minWidth: 200 }}>
        <Typography variant="subtitle2">{t('pwa.installTitle')}</Typography>
        <Typography variant="body2" color="text.secondary">
          {t('pwa.installBody')}
        </Typography>
      </Box>
      <Button size="small" variant="contained" onClick={() => void promptInstall()}>
        {t('pwa.install')}
      </Button>
      <Button size="small" onClick={dismiss}>
        {t('pwa.later')}
      </Button>
    </Paper>
  )
}
