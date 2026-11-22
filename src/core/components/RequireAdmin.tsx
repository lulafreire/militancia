import type { ReactNode } from 'react'
import Alert from '@mui/material/Alert'
import AlertTitle from '@mui/material/AlertTitle'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import { useTranslation } from 'react-i18next'
import { Link as RouterLink } from 'react-router-dom'
import { useAuthStore } from '@/core/stores/auth.store'

// Rotas administrativas exigem role "admin".
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const role = useAuthStore((state) => state.member?.role)

  if (role !== 'admin') {
    return (
      <Box sx={{ maxWidth: 560 }}>
        <Alert severity="warning">
          <AlertTitle>{t('admin.accessDenied')}</AlertTitle>
          <Button component={RouterLink} to="/feed" sx={{ mt: 2 }}>
            {t('errors.backHome')}
          </Button>
        </Alert>
      </Box>
    )
  }

  return <>{children}</>
}
