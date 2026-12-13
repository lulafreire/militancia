import { useState, type FormEvent } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { Navigate, useNavigate, Link as RouterLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { appConfig } from '@/core/config/appConfig'
import { loginSchema } from '@/core/schemas'
import { getApiErrorMessage } from '@/core/services/apiError'
import { login } from '@/core/services/auth.service'
import { useAuthStore } from '@/core/stores/auth.store'
import { LanguageSelector } from '@/core/components/LanguageSelector'

const DEMO_ACCOUNTS = [
  { label: 'Ana (coordenador)', email: 'ana.souza@militancia.org' },
  { label: 'Elisa (admin)', email: 'elisa.rocha@militancia.org' },
  { label: 'Diego (onboarding)', email: 'diego.ferreira@militancia.org' },
]

export function LoginPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const member = useAuthStore((state) => state.member)
  const sessionExpired = useAuthStore((state) => state.sessionExpired)
  const setSession = useAuthStore((state) => state.setSession)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (isAuthenticated && member) {
    return <Navigate to={member.onboardingCompleted ? '/feed' : '/onboarding'} replace />
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    const parsed = loginSchema.safeParse({ email, password })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('auth.wrongCredentials'))
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      const session = await login(parsed.data)
      setSession(session)
      navigate(session.member.onboardingCompleted ? '/feed' : '/onboarding', {
        replace: true,
      })
    } catch (loginError) {
      const status = (loginError as { response?: { status?: number } })?.response?.status
      if (status === 429) {
        setError(t('auth.rateLimited'))
      } else {
        setError(
          appConfig.useMocks
            ? loginError instanceof Error
              ? loginError.message
              : t('auth.wrongCredentials')
            : getApiErrorMessage(loginError, 'auth.backendUnavailable'),
        )
      }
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
        background:
          'radial-gradient(1200px 600px at 20% -10%, rgba(198,40,40,0.14), transparent), var(--mui-palette-background-default)',
      }}
    >
      <Paper
        component="form"
        noValidate
        onSubmit={(event) => void handleSubmit(event)}
        variant="outlined"
        sx={{ width: '100%', maxWidth: 420, p: { xs: 3, sm: 4 } }}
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
                {t('auth.loginTitle')}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {appConfig.partyName}
              </Typography>
            </Box>
          </Box>

          <Typography variant="body2" color="text.secondary">
            {t('auth.loginSubtitle')}
          </Typography>

          {/* O aviso de demonstração (e os atalhos de contas mock) só existem no
              modo mock — em API real eles eram um aviso mentiroso e estático. */}
          {appConfig.useMocks ? (
            <Alert severity="info" icon={false} sx={{ py: 0.5 }}>
              {t('auth.demoHint')}
            </Alert>
          ) : null}

          {sessionExpired ? <Alert severity="warning">{t('errors.sessionExpired')}</Alert> : null}

          <TextField
            label={t('auth.email')}
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          <TextField
            label={t('auth.password')}
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            helperText={t('auth.passwordHint')}
            required
          />

          {error ? <Alert severity="error">{error}</Alert> : null}

          <Button type="submit" variant="contained" size="large" disabled={submitting}>
            {submitting ? t('common.loading') : t('auth.enter')}
          </Button>

          {appConfig.useMocks ? (
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              {DEMO_ACCOUNTS.map((account) => (
                <Chip
                  key={account.email}
                  label={account.label}
                  size="small"
                  variant="outlined"
                  onClick={() => {
                    setEmail(account.email)
                    setPassword('demo123')
                  }}
                />
              ))}
            </Box>
          ) : null}

          <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="center">
            <Button component={RouterLink} to="/cadastro" variant="text" size="small">
              {t('auth.register')}
            </Button>
            <Button component={RouterLink} to="/esqueci-senha" variant="text" size="small">
              {t('auth.forgotPassword')}
            </Button>
          </Stack>

          <LanguageSelector label={t('language.change')} />

          {/* C4/C5 — indicador de ambiente: prova visual do modo em execução
              (API real vs demonstração) para diagnóstico de acesso. */}
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', textAlign: 'center' }}>
            {appConfig.useMocks
              ? 'ambiente: demonstração (mock)'
              : `ambiente: API real (${appConfig.apiBaseUrl})`}
          </Typography>
        </Stack>
      </Paper>
    </Box>
  )
}
