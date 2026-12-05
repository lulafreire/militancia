import { generateToken } from './auth.js'
import { query } from './db.js'
import type { RouteContext } from './types.js'
import type { AuditEntry } from '../../src/core/types/domain.js'

/**
 * Trilha de auditoria das ações administrativas (sprint B6).
 *
 * O mock registra as ações em memória (`src/mocks/db.ts`); aqui elas viram linhas da
 * tabela `audit_log`, que sobrevive à remoção do membro (`actor_id` é `ON DELETE SET NULL`
 * e `actor_id_snapshot` preserva o id exigido pelo contrato).
 *
 * O registro acontece **na mesma transação** da ação que originou a entrada: assim não
 * existe estado intermediário em que a ação foi aplicada sem rastro — nem rastro de uma
 * ação que não chegou a ser aplicada.
 */

/** Dados de uma entrada de auditoria a ser gravada. */
export interface AuditInput {
  /** Identificador do membro que executou a ação. */
  actorId: string
  /** Nome do autor no momento da ação (cópia, sobrevive à remoção do membro). */
  actorName: string
  /** Ação realizada (ex.: `member.role.update`). */
  action: string
  /** Tipo do alvo afetado (ex.: `member`, `post`, `report`). */
  targetType: string
  /** Identificador do alvo afetado. */
  targetId: string
  /** Detalhe opcional, em texto (ex.: `militante → admin`). */
  details?: string
  /** Endereço IP do autor, quando disponível. */
  ip?: string
  /** User-Agent do autor, quando disponível. */
  userAgent?: string
  /** Identificador da requisição, quando disponível. */
  requestId?: string
}

/** Linha de `audit_log` mapeada para o contrato. */
interface AuditRow {
  id: string
  actor_id_snapshot: string
  actor_name: string
  action: string
  target_type: string
  target_id: string
  details: string | null
  created_at: Date
}

/** Executa uma instrução SQL. */
export type SqlExecutor = (text: string, values?: unknown[]) => Promise<unknown>

/**
 * Grava uma entrada de auditoria.
 *
 * Usa a mesma conexão do chamador quando ela é informada (transação), de modo que a
 * entrada e a ação que a originou sejam confirmadas ou revertidas juntas.
 */
export async function recordAudit(
  input: AuditInput,
  client?: { query: (text: string, values?: unknown[]) => Promise<unknown> },
): Promise<void> {
  const executor: SqlExecutor = client
    ? (text, values) => client.query(text, values)
    : (text, values) => query(text, values)
  await executor(
    `INSERT INTO audit_log (
       id, actor_id, actor_id_snapshot, actor_name, action,
       target_type, target_id, details, ip, user_agent, request_id
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      generateToken(),
      input.actorId,
      input.actorId,
      input.actorName,
      input.action,
      input.targetType,
      input.targetId,
      input.details ?? null,
      input.ip ?? null,
      input.userAgent ?? null,
      input.requestId ?? null,
    ],
  )
}

/** Constrói os dados de auditoria a partir da requisição e do autor. */
export function auditInputFrom(
  context: RouteContext,
  actor: { id: string; name: string },
  entry: Omit<AuditInput, 'actorId' | 'actorName' | 'ip' | 'userAgent' | 'requestId'>,
): AuditInput {
  return {
    ...entry,
    actorId: actor.id,
    actorName: actor.name,
    ip: clientIp(context),
    userAgent: context.request.headers.get('user-agent') ?? undefined,
    requestId: context.request.headers.get('x-vercel-id') ?? undefined,
  }
}

/**
 * Extrai o IP do cliente.
 *
 * A Vercel encaminha o IP real em `x-forwarded-for` (a primeira entrada é o cliente que
 * fez a requisição); `x-real-ip` é o fallback. Sem cabeçalho, devolve `undefined`.
 */
export function clientIp(context: RouteContext): string | undefined {
  const forwarded = context.request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  return context.request.headers.get('x-real-ip') ?? undefined
}

/**
 * Lista as entradas de auditoria, mais recentes primeiro.
 *
 * O limite evita que a rota devolva a trilha inteira em bases grandes; o painel admin
 * mostra as entradas mais recentes.
 */
export async function listAuditEntries(limit = 100): Promise<AuditEntry[]> {
  const rows = await query<AuditRow>(
    `SELECT id, actor_id_snapshot, actor_name, action,
            target_type, target_id, details, created_at
       FROM audit_log
      ORDER BY created_at DESC, id DESC
      LIMIT $1`,
    [limit],
  )

  return rows.map((row) => ({
    id: row.id,
    actorId: row.actor_id_snapshot,
    actorName: row.actor_name,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    createdAt: row.created_at.toISOString(),
    ...(row.details ? { details: row.details } : {}),
  }))
}
