// F2 — catálogo de áreas de interesse (mesmo conjunto da migration 007 e do
// servidor em `server/lib/interestAreas.ts`). As labels são traduzidas via
// i18n (`interests.<slug>`); o slug é o identificador trocado no contrato.
import type { InterestArea } from '@/core/types/domain'

export const INTEREST_AREAS: InterestArea[] = [
  'cultura',
  'esportes',
  'formacao',
  'mulheres',
  'negro',
  'sindical',
  'juventude',
  'lgbtqia',
]
