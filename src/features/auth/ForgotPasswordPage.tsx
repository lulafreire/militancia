import { useState, type FormEvent } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { Link as RouterLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { appConfig } from '@/core/config/appConfig'
import { forgotPasswordSchema } from '@/core/schemas'
import { getApiErrorMessage } from '@/core/services/apiError'
import { requestPasswordReset } from '@/core/services/auth.service'

/** Recuperação de senha: envia um link de uso único por e-mail. */
export function ForgotPasswordPage() {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const parsed = forgotPasswordSchema.safeParse({ email })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('common.error'))
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      await requestPasswordReset(parsed.data.email)
      setDone(true)
    } catch (resetError) {
      setError(
        appConfig.useMocks
          ? resetError instanceof Error
            ? resetError.message
            : t('common.error')
          : getApiErrorMessage(resetError, t('common.error')),
      )
    } finally {
      setSubmitting(false)
    }
  }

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
      <Paper
        component="form"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
        variant="outlined"
        sx={{ width: '100%', maxWidth: 440, p: { xs: 3, sm: 4 } }}
      >
        <Stack spacing={2.5}>
          <Typography variant="h6" component="h1">
            {t('auth.forgotPasswordTitle')}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('auth.forgotPasswordSubtitle')}
          </Typography>

          {done ? (
            <Alert severity="success">{t('auth.forgotPasswordDone')}</Alert>
          ) : (
            <>
              <TextField
                label={t('auth.email')}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />

              {error ? <Alert severity="error">{error}</Alert> : null}

              <Button type="submit" variant="contained" size="large" disabled={submitting}>
                {submitting ? t('common.loading') : t('auth.forgotPassword')}
              </Button>
            </>
          )}

          <Button component={RouterLink} to="/login" variant="text">
            {t('auth.forgotPasswordBack')}
          </Button>
        </Stack>
      </Paper>
    </Box>
  )
}
