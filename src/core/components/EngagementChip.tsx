import Chip from '@mui/material/Chip'
import { useAuthStore } from '@/core/stores/auth.store'
import { getEngagementLevel } from '@/core/services/engagementCalculator'
import { formatNumber } from '@/core/utils/format'

interface EngagementChipProps {
  points: number
  showPoints?: boolean
}

/**
 * E4 — o nível (bronze/prata/ouro) é informação de gestão: visível apenas
 * para administradores. Para os demais papéis o chip não é renderizado.
 */
export function EngagementChip({ points, showPoints = true }: EngagementChipProps) {
  const isAdmin = useAuthStore((state) => state.member?.role === 'admin')
  const level = getEngagementLevel(points)

  if (!isAdmin) return null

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
