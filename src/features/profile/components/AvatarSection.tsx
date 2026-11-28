import { useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import DeleteIcon from '@mui/icons-material/Delete'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import { useTranslation } from 'react-i18next'
import { InitialsAvatar } from '@/core/components/InitialsAvatar'
import { FeedbackSnackbar } from '@/core/components/FeedbackSnackbar'
import { useUpdateAvatar } from '../hooks/useProfile'
import { ImageUploadError, prepareImage, validateImageFile } from '@/features/feed/utils/images'

interface AvatarSectionProps {
  memberId: string
  name: string
  avatarUrl?: string
}

/** Envio e remoção da foto do perfil (P1-04). */
export function AvatarSection({ memberId, name, avatarUrl }: AvatarSectionProps) {
  const { t } = useTranslation()
  const updateAvatar = useUpdateAvatar()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    const validation = validateImageFile(file)
    if (validation) {
      setError(t(`feed.imageErrors.${validation}`))
      return
    }
    setError(null)
    try {
      const dataUrl = await prepareImage(file)
      updateAvatar.mutate(
        { memberId, dataUrl },
        {
          onSuccess: () => setFeedback(t('profile.avatarUpdated')),
          onError: (mutationError) =>
            setFeedback(
              mutationError instanceof Error ? mutationError.message : t('common.error'),
            ),
        },
      )
    } catch (uploadError) {
      const code = uploadError instanceof ImageUploadError ? uploadError.code : 'readFailed'
      setError(t(`feed.imageErrors.${code}`))
    }
  }

  const handleRemove = () => {
    updateAvatar.mutate(
      { memberId, dataUrl: undefined },
      {
        onSuccess: () => setFeedback(t('profile.avatarRemoved')),
        onError: (mutationError) =>
          setFeedback(mutationError instanceof Error ? mutationError.message : t('common.error')),
      },
    )
  }

  return (
    <Stack spacing={1.5}>
      <Typography variant="subtitle2">{t('profile.avatar')}</Typography>
      <Stack direction="row" spacing={2} alignItems="center">
        <InitialsAvatar name={name} avatarUrl={avatarUrl} size={72} />
        <Box>
          <Stack direction="row" spacing={1}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<UploadFileIcon />}
              onClick={() => fileInputRef.current?.click()}
              disabled={updateAvatar.isPending}
            >
              {t('profile.avatarUpload')}
            </Button>
            {avatarUrl ? (
              <IconButton
                aria-label={t('profile.avatarRemove')}
                onClick={handleRemove}
                disabled={updateAvatar.isPending}
                color="error"
              >
                <DeleteIcon />
              </IconButton>
            ) : null}
          </Stack>
          <Typography variant="caption" color="text.secondary">
            {t('profile.avatarHint')}
          </Typography>
        </Box>
      </Stack>
      <input
        ref={fileInputRef}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp"
        onChange={(event) => {
          void handleFile(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      {error ? (
        <Typography variant="caption" color="error">
          {error}
        </Typography>
      ) : null}
      <FeedbackSnackbar
        open={Boolean(feedback)}
        message={feedback}
        severity="success"
        onClose={() => setFeedback(null)}
      />
    </Stack>
  )
}
