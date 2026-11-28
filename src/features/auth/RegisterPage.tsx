import { useState, type FormEvent } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { Link as RouterLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { appConfig } from '@/core/config/appConfig'
import { registerSchema } from '@/core/schemas'
import { getApiErrorMessage } from '@/core/services/apiError'
import { register } from '@/core/services/auth.service'
import { useAuthStore } from '@/core/stores/auth.store'

/** Cadastro de novo militante (P1-07). */
export function RegisterPage() {
  const { t } = useTranslation()
  const setSession = useAuthStore((state) => state.setSession)

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const parsed = registerSchema.safeParse({ name, email, password, confirmPassword, consent })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('common.error'))
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      const session = await register(parsed.data)
      setSession(session)
      setDone(true)
    } catch (registerError) {
      setError(
        appConfig.useMocks
          ? registerError instanceof Error
            ? registerError.message
            : t('common.error')
          : getApiErrorMessage(registerError, t('common.error')),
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
        sx={{ width: '100%', maxWidth: 460, p: { xs: 3, sm: 4 } }}
      >
        <Stack spacing={2.5}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Box
              component="img"
              src={appConfig.logoUrl}
              alt=""
              sx={{ width: 48, height: 48, borderRadius: '12px' }}
            />
            <Box>
              <Typography variant="h6" component="h1" lineHeight={1.2}>
                {t('auth.registerTitle')}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {appConfig.partyName}
              </Typography>
            </Box>
          </Box>

          <Typography variant="body2" color="text.secondary">
            {t('auth.registerSubtitle')}
          </Typography>

          {done ? (
            <Alert severity="success">{t('auth.registerDone', { email })}</Alert>
          ) : (
            <>
              <TextField
                label={t('onboarding.name')}
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
              <TextField
                label={t('auth.email')}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
              <TextField
                label={t('auth.password')}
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
              <FormControlLabel
                control={
                  <Checkbox
                    checked={consent}
                    onChange={(event) => setConsent(event.target.checked)}
                    size="small"
                  />
                }
                label={
                  <Typography variant="body2" color="text.secondary">
                    {t('events.consent')}{' '}
                    <Typography
                      component={RouterLink}
                      to="/privacidade"
                      target="_blank"
                      rel="noreferrer"
                      variant="body2"
                      color="primary"
                      sx={{ textDecoration: 'none', fontWeight: 700 }}
                    >
                      {t('events.privacyPolicy')}
                    </Typography>
                  </Typography>
                }
              />

              {error ? <Alert severity="error">{error}</Alert> : null}

              <Button type="submit" variant="contained" size="large" disabled={submitting}>
                {submitting ? t('common.loading') : t('auth.register')}
              </Button>
            </>
          )}

          <Button component={RouterLink} to="/login" variant="text">
            {t('auth.registerExisting')} {t('auth.enter')}
          </Button>
        </Stack>
      </Paper>
    </Box>
  )
}
