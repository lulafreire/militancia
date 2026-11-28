import Chip from '@mui/material/Chip'
import { getEngagementLevel } from '@/core/services/engagementCalculator'
import { formatNumber } from '@/core/utils/format'

interface EngagementChipProps {
  points: number
  showPoints?: boolean
}

export function EngagementChip({ points, showPoints = true }: EngagementChipProps) {
  const level = getEngagementLevel(points)
  return (
    <Chip
      size="small"
      variant="outlined"
      label={showPoints ? `${level.label} · ${formatNumber(points)} pts` : level.label}
      sx={{
        // O texto usa a cor primária do tema para manter contraste AA;
        // a cor do nível permanece na borda para preservar a identificação visual.
        color: 'text.primary',
        borderColor: level.color,
        bgcolor: `${level.color}14`,
      }}
    />
  )
}
