import { generateToken } from './auth.js'
import type { EngagementEvent, EngagementLevel, EngagementLevelInfo } from '../../src/core/types/domain.js'

/**
 * Eventos de engajamento aceitos pela tabela `engagement_events`.
 *
 * Mesma lista do `CHECK` do schema e do tipo `EngagementEvent` do front.
 */
export type EngagementEventType = 'check-in' | 'rsvp' | 'post' | 'interaction' | 'no-show'

/**
 * Executor de SQL usado para gravar o evento de engajamento.
 *
 * Aceita tanto a função `query` do pool quanto o cliente de uma transação — o
 * registro do engajamento precisa acontecer **na mesma transação** da ação que o
 * originou (a publicação, a curtida, o comentário), para que não exista estado
 * intermediário em que o ponto existe sem a ação (ou vice-versa).
 */
export interface EngagementExecutor {
  query: (text: string, values?: unknown[]) => Promise<unknown>
}

/** Dados de um evento de engajamento a ser registrado. */
export interface EngagementInput {
  /** Membro que pontua. */
  memberId: string
  /** Tipo do evento (define quantos pontos vale). */
  type: EngagementEventType
  /** Quantidade de pontos (padrão: 1). */
  quantity?: number
  /** Objeto que originou o ponto (post, evento, comentário...). */
  referenceId?: string
  /** Momento do evento (padrão: agora). */
  occurredAt?: string
}

// Regra de pontuação de engajamento.
// Fonte da verdade: o backend aplica as mesmas regras que o mock do front.
export const ENGAGEMENT_POINTS = {
  'check-in': 10,
  rsvp: 5,
  post: 3,
  interaction: 1,
  'no-show': -5,
} as const satisfies Record<string, number>

// Interações sociais rendem no máximo +10 pontos por dia.
export const DAILY_INTERACTION_CAP = 10

export const ENGAGEMENT_LEVELS: ReadonlyArray<{
  id: EngagementLevel
  label: string
  minPoints: number
  color: string
}> = [
  { id: 'bronze', label: 'Bronze', minPoints: 0, color: '#A1887F' },
  { id: 'prata', label: 'Prata', minPoints: 100, color: '#90A4AE' },
  { id: 'ouro', label: 'Ouro', minPoints: 250, color: '#F9A825' },
  { id: 'platina', label: 'Platina', minPoints: 500, color: '#78909C' },
  { id: 'lider', label: 'Líder', minPoints: 1000, color: '#C62828' },
]

/** Chave de dia (YYYY-MM-DD) para aplicar o teto diário de interações. */
function dayKey(occurredAt: string): string {
  const parsed = new Date(occurredAt)
  if (Number.isNaN(parsed.getTime())) return 'invalid'
  return parsed.toISOString().slice(0, 10)
}

/** Quantidade de pontos de interação já usados em um dia. */
export function countDailyInteractions(
  events: EngagementEvent[],
  occurredAt: string,
): number {
  const day = dayKey(occurredAt)
  if (day === 'invalid') return 0

  return events.reduce((total, event) => {
    if (event.type !== 'interaction' || dayKey(event.occurredAt) !== day) return total
    return total + (event.quantity ?? 1)
  }, 0)
}

/** Indica se ainda cabe uma interação no dia (antes de gravar o evento). */
export function hasDailyInteractionQuota(events: EngagementEvent[], occurredAt: string): boolean {
  return countDailyInteractions(events, occurredAt) < DAILY_INTERACTION_CAP
}

/**
 * Calcula a pontuação total a partir dos eventos, aplicando o teto diário de
 * interações. O total nunca é negativo.
 */
export function computeEngagementPoints(events: EngagementEvent[]): number {
  let total = 0
  const interactionsUsedByDay = new Map<string, number>()

  for (const event of events) {
    const quantity = event.quantity ?? 1
    if (Number.isNaN(new Date(event.occurredAt).getTime())) continue

    const points = ENGAGEMENT_POINTS[event.type as keyof typeof ENGAGEMENT_POINTS]

    switch (event.type) {
      case 'check-in':
      case 'rsvp':
      case 'post': {
        total += points * quantity
        break
      }
      case 'no-show': {
        total += points * quantity
        break
      }
      case 'interaction': {
        const day = dayKey(event.occurredAt)
        const used = interactionsUsedByDay.get(day) ?? 0
        const allowed = Math.min(quantity, Math.max(0, DAILY_INTERACTION_CAP - used))
        interactionsUsedByDay.set(day, used + allowed)
        total += points * allowed
        break
      }
      default: {
        const exhaustiveCheck: never = event.type as never
        void exhaustiveCheck
      }
    }
  }

  return Math.max(0, total)
}

/**
 * Devolve o nível de engajamento, próximo nível e percentual de progresso.
 */
export function getEngagementLevel(points: number): EngagementLevelInfo {
  const safePoints = Math.max(0, points)
  let current = ENGAGEMENT_LEVELS[0]
  let next: (typeof ENGAGEMENT_LEVELS)[number] | undefined
  for (const level of ENGAGEMENT_LEVELS) {
    if (safePoints >= level.minPoints) {
      current = level
    } else if (!next) {
      next = level
    }
  }

  const progressToNext = next
    ? Math.round(((safePoints - current.minPoints) / (next.minPoints - current.minPoints)) * 100)
    : 100

  return {
    id: current.id,
    label: current.label,
    minPoints: current.minPoints,
    color: current.color,
    nextLevel: next ? { label: next.label, minPoints: next.minPoints } : null,
    progressToNext: Math.min(100, Math.max(0, progressToNext)),
  }
}

/**
 * Registra um evento de engajamento e atualiza o total materializado do membro.
 *
 * `members.engagement_points` é um **total materializado**: o schema exige que ele
 * seja atualizado na mesma transação que insere a linha de origem (`engagement_events`).
 * Sem esse passo, o diretório e o perfil mostrariam sempre o total do *seed*, e o
 * app em modo API divergiria do mock.
 *
 * Para `interaction` (curtir e comentar) vale o teto de **+10 pontos por dia**: quando
 * a cota do dia já foi usada, o evento nem é gravado — é o mesmo comportamento do
 * mock (`recordInteraction` em `src/mocks/db.ts`).
 *
 * Devolve `true` quando o evento foi registrado e `false` quando a cota diária
 * impediu o registro.
 */
export async function recordEngagementEvent(
  input: EngagementInput,
  executor: EngagementExecutor,
): Promise<boolean> {
  const quantity = input.quantity ?? 1
  const occurredAt = input.occurredAt ?? new Date().toISOString()

  if (input.type === 'interaction') {
    const used = await countDailyInteractionsInDb(input.memberId, occurredAt, executor)
    if (used >= DAILY_INTERACTION_CAP) return false
  }

  const points = ENGAGEMENT_POINTS[input.type] * quantity

  await executor.query(
    `INSERT INTO engagement_events (id, member_id, type, occurred_at, quantity, reference_id)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      generateToken(),
      input.memberId,
      input.type,
      occurredAt,
      quantity,
      input.referenceId ?? null,
    ],
  )

  // `GREATEST(0, ...)` preserva o `CHECK (engagement_points >= 0)` do schema mesmo
  // quando o evento é um `no-show` (−5).
  await executor.query(
    `UPDATE members
        SET engagement_points = GREATEST(0, engagement_points + $1)
      WHERE id = $2`,
    [points, input.memberId],
  )

  return true
}

/**
 * Soma as interações já registradas no dia do membro (para aplicar o teto diário).
 *
 * A janela é calculada em UTC, o mesmo corte usado pelo mock (`dayKey`).
 */
async function countDailyInteractionsInDb(
  memberId: string,
  occurredAt: string,
  executor: EngagementExecutor,
): Promise<number> {
  const day = occurredAt.slice(0, 10)
  const start = `${day}T00:00:00.000Z`
  const end = new Date(`${day}T00:00:00.000Z`)
  end.setUTCDate(end.getUTCDate() + 1)

  const result = (await executor.query(
    `SELECT COALESCE(SUM(quantity), 0)::int AS used
       FROM engagement_events
      WHERE member_id = $1
        AND type = 'interaction'
        AND occurred_at >= $2
        AND occurred_at < $3`,
    [memberId, start, end.toISOString()],
  )) as { rows?: Array<{ used: number }> } | undefined

  return Number(result?.rows?.[0]?.used ?? 0)
}
