import { useState, type FormEvent } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { resetPasswordSchema } from '@/core/schemas'
import { getApiErrorMessage } from '@/core/services/apiError'
import { resetPassword } from '@/core/services/auth.service'

/** Define a nova senha usando o token de uso único enviado por e-mail. */
export function ResetPasswordPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') ?? ''

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const parsed = resetPasswordSchema.safeParse({ token, password, confirmPassword })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('common.error'))
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      await resetPassword(parsed.data.token, parsed.data.password)
      setDone(true)
    } catch (resetError) {
      setError(getApiErrorMessage(resetError, t('auth.resetPasswordInvalid')))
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
            {t('auth.resetPasswordTitle')}
          </Typography>

          {done ? (
            <>
              <Alert severity="success">{t('auth.resetPasswordDone')}</Alert>
              <Button variant="contained" onClick={() => navigate('/login')}>
                {t('auth.enter')}
              </Button>
            </>
          ) : (
            <>
              <TextField
                label={t('auth.newPassword')}
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                helperText={t('auth.passwordHint')}
                required
              />
              <TextField
                label={t('auth.confirmPassword')}
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />

              {error ? <Alert severity="error">{error}</Alert> : null}

              <Button type="submit" variant="contained" size="large" disabled={submitting}>
                {submitting ? t('common.loading') : t('auth.resetPassword')}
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
