import Chip from '@mui/material/Chip'
import { useAuthStore } from '@/core/stores/auth.store'
import { getEngagementLevel } from '@/core/services/engagementCalculator'
import { formatNumber } from '@/core/utils/format'

interface EngagementChipProps {
  points: number
  showPoints?: boolean
}

/**
 * E4 — o nível (bronze/prata/ouro) é informação de gestão: visível para
 * **admin e dirigente** (hierarquia decidida pelo titular). Para o militante
 * o chip não é renderizado.
 */
export function EngagementChip({ points, showPoints = true }: EngagementChipProps) {
  const papel = useAuthStore((state) => state.member?.role)
  const gestor = papel === 'admin' || papel === 'dirigente'
  const level = getEngagementLevel(points)

  if (!gestor) return null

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
