import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { Link as RouterLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

export function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <Box sx={{ py: 10, textAlign: 'center' }}>
      <Typography variant="h2" fontWeight={800} color="primary">
        404
      </Typography>
      <Typography variant="h6" sx={{ mt: 1 }}>
        {t('errors.notFound')}
      </Typography>
      <Button component={RouterLink} to="/feed" variant="contained" sx={{ mt: 3 }}>
        {t('errors.backHome')}
      </Button>
    </Box>
  )
}
