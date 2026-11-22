import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'
import { useTranslation } from 'react-i18next'

interface LoadingStateProps {
  label?: string
  minHeight?: number
}

export function LoadingState({ label, minHeight = 240 }: LoadingStateProps) {
  const { t } = useTranslation()
  return (
    <Box
      role="status"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        minHeight,
      }}
    >
      <CircularProgress size={32} />
      <Typography variant="body2" color="text.secondary">
        {label ?? t('common.loading')}
      </Typography>
    </Box>
  )
}
