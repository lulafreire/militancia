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
        color: level.color,
        borderColor: level.color,
        bgcolor: `${level.color}14`,
      }}
    />
  )
}
