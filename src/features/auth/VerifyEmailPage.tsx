import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import { Link as RouterLink, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { appConfig } from '@/core/config/appConfig'
import { getApiErrorMessage } from '@/core/services/apiError'
import { verifyEmail } from '@/core/services/auth.service'
import { useAuthStore } from '@/core/stores/auth.store'

/** Confirmação de e-mail do cadastro (P1-07). */
export function VerifyEmailPage() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') ?? ''
  const member = useAuthStore((state) => state.member)
  const [status, setStatus] = useState<'pending' | 'success' | 'error'>('pending')
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      setStatus('error')
      setMessage(t('auth.resetPasswordInvalid'))
      return
    }

    let active = true
    void verifyEmail(token)
      .then(() => {
        if (!active) return
        setStatus('success')
      })
      .catch((error) => {
        if (!active) return
        setStatus('error')
        setMessage(getApiErrorMessage(error, t('auth.resetPasswordInvalid')))
      })

    return () => {
      active = false
    }
  }, [token, t])

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        p: 2,
      }}
    >
      <Paper variant="outlined" sx={{ width: '100%', maxWidth: 440, p: { xs: 3, sm: 4 } }}>
        <Stack spacing={2.5}>
          <Typography variant="h6" component="h1">
            {t('auth.verifyEmailTitle')}
          </Typography>

          {status === 'pending' ? <Alert severity="info">{t('common.loading')}</Alert> : null}
          {status === 'success' ? (
            <Alert severity="success">{t('auth.verifyEmailSuccess')}</Alert>
          ) : null}
          {status === 'error' ? (
            <Alert severity="error">{message ?? t('auth.resetPasswordInvalid')}</Alert>
          ) : null}

          <Typography variant="body2" color="text.secondary">
            {t('auth.verifyEmailBody', { email: member?.email ?? '' })}
          </Typography>

          {appConfig.useMocks ? (
            <Alert severity="info" icon={false}>
              {t('auth.demoHint')}
            </Alert>
          ) : null}

          <Button component={RouterLink} to="/login" variant="contained">
            {t('auth.enter')}
          </Button>
        </Stack>
      </Paper>
    </Box>
  )
}
