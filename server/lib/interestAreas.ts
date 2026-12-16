/**
 * F2 — catálogo de áreas de interesse (mesmo conjunto da migration 007 e do
 * front em `src/core/config/interestAreas.ts`).
 *
 * É uma constante compartilhada (e não `GET /interest-areas`) porque o conjunto
 * é fixo e pequeno: o front já precisa das labels i18n compiladas, e o servidor
 * só precisa validar os slugs. O catálogo no banco (`interest_areas`) garante a
 * integridade referencial de `member_interests` e `events.area_slug`.
 */

export const INTEREST_AREAS = [
  'cultura',
  'esportes',
  'formacao',
  'mulheres',
  'negro',
  'sindical',
  'juventude',
  'lgbtqia',
] as const

export type InterestArea = (typeof INTEREST_AREAS)[number]

/**
 * Valida a lista de interesses enviada pelo front (OnboardingInput.interests).
 * Aceita `undefined` (sem alteração), array vazio (limpa tudo) e slugs válidos
 * (duplicados são descartados). Retorna mensagem de erro para slug desconhecido.
 */
export function validarInteresses(
  valor: unknown,
): { ok: true; interests: string[] } | { ok: false; message: string } {
  if (valor === undefined) {
    return { ok: true, interests: [] }
  }
  if (!Array.isArray(valor)) {
    return { ok: false, message: 'As áreas de interesse devem ser uma lista.' }
  }
  if (valor.length > INTEREST_AREAS.length) {
    return { ok: false, message: 'Lista de áreas de interesse inválida.' }
  }
  const unicos = new Set<string>()
  for (const item of valor) {
    if (typeof item !== 'string' || !INTEREST_AREAS.includes(item as InterestArea)) {
      return {
        ok: false,
        message: `Área de interesse inválida. Use ${INTEREST_AREAS.map((area) => `\`${area}\``).join(', ')}.`,
      }
    }
    unicos.add(item)
  }
  return { ok: true, interests: [...unicos] }
}
