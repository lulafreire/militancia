import Box from '@mui/material/Box'
import Paper from '@mui/material/Paper'
import Skeleton from '@mui/material/Skeleton'
import Stack from '@mui/material/Stack'
import { useTranslation } from 'react-i18next'

export type LoadingStateVariant = 'content' | 'cards' | 'detail' | 'map'

interface LoadingStateProps {
  label?: string
  minHeight?: number
  variant?: LoadingStateVariant
}

/**
 * Placeholder de carregamento sem deslocamento de layout. O texto acessível continua
 * disponível para leitores de tela, enquanto a interface exibe skeletons.
 */
export function LoadingState({ label, minHeight = 240, variant = 'content' }: LoadingStateProps) {
  const { t } = useTranslation()
  const accessibleLabel = label ?? t('common.loading')

  if (variant === 'map') {
    return (
      <Box
        role="status"
        aria-live="polite"
        aria-label={accessibleLabel}
        sx={{ minHeight, borderRadius: 3, overflow: 'hidden' }}
      >
        <Skeleton
          variant="rectangular"
          height="100%"
          sx={{ minHeight }}
          animation="wave"
          aria-hidden="true"
        />
      </Box>
    )
  }

  if (variant === 'cards') {
    return (
      <Box
        role="status"
        aria-live="polite"
        aria-label={accessibleLabel}
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
          gap: 2,
          minHeight,
        }}
      >
        {Array.from({ length: 6 }, (_, index) => (
          <Paper key={index} variant="outlined" sx={{ p: 2 }} aria-hidden="true">
            <Skeleton variant="text" width="55%" height={32} />
            <Skeleton variant="text" width="35%" />
            <Skeleton variant="rounded" height={72} sx={{ mt: 1 }} />
          </Paper>
        ))}
      </Box>
    )
  }

  if (variant === 'detail') {
    return (
      <Box role="status" aria-live="polite" aria-label={accessibleLabel} sx={{ minHeight }}>
        <Paper variant="outlined" sx={{ p: 3 }} aria-hidden="true">
          <Skeleton variant="text" width="45%" height={40} />
          <Skeleton variant="text" width="90%" />
          <Skeleton variant="text" width="75%" />
          <Skeleton variant="rounded" height={110} sx={{ mt: 2 }} />
          <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
            <Skeleton variant="rounded" width={132} height={40} />
            <Skeleton variant="rounded" width={132} height={40} />
          </Stack>
        </Paper>
      </Box>
    )
  }

  return (
    <Box role="status" aria-live="polite" aria-label={accessibleLabel} sx={{ minHeight, py: 1 }}>
      <Stack spacing={1.5} aria-hidden="true">
        <Skeleton variant="text" width="92%" height={32} />
        <Skeleton variant="text" width="88%" />
        <Skeleton variant="text" width="65%" />
      </Stack>
    </Box>
  )
}
