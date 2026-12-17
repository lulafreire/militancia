import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import InstallMobileIcon from '@mui/icons-material/InstallMobile'
import { useTranslation } from 'react-i18next'
import { isIos, useInstallPrompt } from '@/core/hooks/useInstallPrompt'
import { useUiStore } from '@/core/stores/ui.store'

/**
 * Banner de instalação do PWA (C8/PWA — montado na raiz, em qualquer rota).
 *
 * - **Android/desktop (Chrome/Edge)**: quando o navegador dispara
 *   `beforeinstallprompt`, oferece o diálogo nativo de instalação.
 * - **iOS**: o evento não existe — mostra a instrução manual (Compartilhar →
 *   "Adicionar à Tela de Início").
 * - "Depois" dispensa o banner de forma persistente (preferência do usuário).
 */
export function InstallBanner() {
  const { t } = useTranslation()
  const { canInstall, promptInstall, dismiss } = useInstallPrompt()
  const dismissed = useUiStore((state) => state.installBannerDismissed)
  const ios = isIos()

  // iOS: instrução manual (o evento nativo não dispara nessa plataforma).
  if (ios) {
    if (dismissed) return null
    return (
      <Paper
        variant="outlined"
        role="status"
        sx={{ p: 2, mb: 2, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}
      >
        <InstallMobileIcon color="primary" />
        <Box sx={{ flex: 1, minWidth: 200 }}>
          <Typography variant="subtitle2">{t('pwa.installIosTitle')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('pwa.installIosBody')}
          </Typography>
        </Box>
        <Button size="small" onClick={dismiss}>
          {t('pwa.later')}
        </Button>
      </Paper>
    )
  }

  if (!canInstall) return null

  return (
    <Paper
      variant="outlined"
      role="status"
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
