import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { Link as RouterLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { appConfig } from '@/core/config/appConfig'

// Política de privacidade pública (destino do consentimento LGPD do RSVP).
export function PrivacyPage() {
  const { t } = useTranslation()

  const section = (title: string, body: string) => (
    <Box component="section">
      <Typography variant="subtitle1" fontWeight={700}>
        {title}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {body}
      </Typography>
    </Box>
  )

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: 'background.default', py: 4 }}>
      <Container maxWidth="md">
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 4 } }}>
          <Typography variant="h4" component="h1" gutterBottom>
            {t('privacy.title')}
          </Typography>
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 3 }}>
            {t('privacy.updated')}
          </Typography>

          <Stack spacing={2.5}>
            {section(
              t('privacy.whoTitle'),
              t('privacy.whoBody', { controller: appConfig.dataControllerName }),
            )}
            {section(t('privacy.collectTitle'), t('privacy.collectBody'))}
            {section(t('privacy.useTitle'), t('privacy.useBody'))}
            {section(t('privacy.rightsTitle'), t('privacy.rightsBody'))}
            {section(
              t('privacy.contactTitle'),
              t('privacy.contactBody', { email: appConfig.supportEmail }),
            )}
          </Stack>

          <Button component={RouterLink} to="/login" sx={{ mt: 3 }}>
            {t('privacy.back')}
          </Button>
        </Paper>
      </Container>
    </Box>
  )
}
