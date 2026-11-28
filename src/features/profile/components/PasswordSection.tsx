import { useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'
import { changePasswordSchema } from '@/core/schemas'
import { useAuthStore } from '@/core/stores/auth.store'
import { useChangePassword } from '../hooks/useProfile'

/** Troca de senha do usuário logado (P1-04). */
export function PasswordSection() {
  const { t } = useTranslation()
  const memberId = useAuthStore((state) => state.member?.id)
  const changePassword = useChangePassword()
  const [currentPassword, setCurrentPassword] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const handleSubmit = () => {
    const parsed = changePasswordSchema.safeParse({ currentPassword, password, confirmPassword })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? t('common.error'))
      setDone(false)
      return
    }
    setError(null)
    changePassword.mutate(
      { memberId: memberId ?? '', currentPassword, password },
      {
        onSuccess: () => {
          setCurrentPassword('')
          setPassword('')
          setConfirmPassword('')
          setDone(true)
        },
        onError: (mutationError) => {
          setDone(false)
          setError(
            mutationError instanceof Error ? mutationError.message : t('auth.changePasswordWrong'),
          )
        },
      },
    )
  }

  return (
    <Stack spacing={1.5}>
      <Typography variant="subtitle2">{t('profile.changePassword')}</Typography>
      <TextField
        size="small"
        type="password"
        label={t('auth.currentPassword')}
        autoComplete="current-password"
        value={currentPassword}
        onChange={(event) => setCurrentPassword(event.target.value)}
      />
      <TextField
        size="small"
        type="password"
        label={t('auth.newPassword')}
        autoComplete="new-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        helperText={t('auth.passwordHint')}
      />
      <TextField
        size="small"
        type="password"
        label={t('auth.confirmPassword')}
        autoComplete="new-password"
        value={confirmPassword}
        onChange={(event) => setConfirmPassword(event.target.value)}
      />
      {error ? <Alert severity="error">{error}</Alert> : null}
      {done ? <Alert severity="success">{t('profile.changePasswordDone')}</Alert> : null}
      <Box>
        <Button
          size="small"
          variant="outlined"
          onClick={handleSubmit}
          disabled={changePassword.isPending}
        >
          {t('profile.changePassword')}
        </Button>
      </Box>
    </Stack>
  )
}
