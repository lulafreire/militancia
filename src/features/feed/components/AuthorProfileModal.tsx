import { useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import IconButton from '@mui/material/IconButton'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import PlaceIcon from '@mui/icons-material/Place'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { InitialsAvatar } from '@/core/components/InitialsAvatar'
import { formatRelativeTime } from '@/core/utils/format'
import { fetchMemberProfile } from '@/features/directory/services/directory.service'

interface AuthorProfileModalProps {
  open: boolean
  memberId?: string
  fallbackName: string
  onClose: () => void
}

/**
 * E2 — modal com o perfil do autor da publicação.
 *
 * Mobile: a foto ocupa toda a largura da tela. Web: o diálogo é limitado
 * (`maxWidth: "sm"`), dando tamanho razoável de visualização. Bio e
 * localização aparecem logo abaixo da foto.
 */
export function AuthorProfileModal({ open, memberId, fallbackName, onClose }: AuthorProfileModalProps) {
  const { t } = useTranslation()
  const [imagemFalhou, setImagemFalhou] = useState(false)

  useEffect(() => {
    // Reabrir o modal repõe a tentativa de exibir a foto.
    if (open) setImagemFalhou(false)
  }, [open])

  const perfil = useQuery({
    queryKey: ['member-profile', memberId],
    queryFn: () => fetchMemberProfile(memberId ?? ''),
    enabled: open && Boolean(memberId),
    staleTime: 60_000,
  })

  const dados = perfil.data

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      aria-label={t('feed.authorProfileTitle', { name: fallbackName })}
    >
      <Box sx={{ position: 'relative' }}>
        <IconButton
          aria-label={t('common.close')}
          onClick={onClose}
          sx={{
            position: 'absolute',
            top: 8,
            right: 8,
            zIndex: 1,
            bgcolor: 'rgba(0, 0, 0, 0.55)',
            color: 'common.white',
            '&:hover': { bgcolor: 'rgba(0, 0, 0, 0.75)' },
          }}
        >
          <CloseIcon />
        </IconButton>

        {perfil.isLoading ? (
          <Typography variant="body2" color="text.secondary" sx={{ p: 3, textAlign: 'center' }}>
            {t('common.loading')}
          </Typography>
        ) : perfil.isError ? (
          <DialogContent>
            <Alert
              severity="error"
              action={
                <Button color="inherit" size="small" onClick={() => void perfil.refetch()}>
                  {t('common.retry')}
                </Button>
              }
            >
              {t('common.error')}
            </Alert>
          </DialogContent>
        ) : (
          <DialogContent sx={{ p: 0 }}>
            {/* Foto: largura total no mobile; limitada pelo maxWidth do diálogo na web. */}
            {dados?.avatarUrl && !imagemFalhou ? (
              <Box
                component="img"
                src={dados.avatarUrl}
                alt={t('feed.photoAlt', { name: dados.name, index: 1 })}
                onError={() => setImagemFalhou(true)}
                sx={{ display: 'block', width: '100%', maxHeight: 480, objectFit: 'cover' }}
              />
            ) : (
              <Box sx={{ display: 'flex', justifyContent: 'center', pt: 4 }}>
                <InitialsAvatar name={dados?.name ?? fallbackName} size={140} />
              </Box>
            )}

            <Stack spacing={1.5} sx={{ p: 3 }}>
              <Typography variant="h6" component="h2" lineHeight={1.2}>
                {dados?.name ?? fallbackName}
              </Typography>

              {dados?.city ? (
                <Chip
                  size="small"
                  icon={<PlaceIcon />}
                  label={`${dados.city} · ${dados.state}`}
                  sx={{ width: 'fit-content' }}
                />
              ) : null}

              {dados?.bio ? (
                <Typography variant="body1" sx={{ whiteSpace: 'pre-wrap' }}>
                  {dados.bio}
                </Typography>
              ) : null}

              {dados?.joinedAt ? (
                <Typography variant="caption" color="text.secondary">
                  {t('feed.memberSince', {
                    date: formatRelativeTime(dados.joinedAt),
                  })}
                </Typography>
              ) : null}
            </Stack>
          </DialogContent>
        )}
      </Box>
    </Dialog>
  )
}
