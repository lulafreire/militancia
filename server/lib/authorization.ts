import { validateAccessToken } from './auth.js'
import { query } from './db.js'
import { json } from './http.js'
import type { RouteContext } from './types.js'
import type { MemberRole } from '../../src/core/types/domain.js'

/**
 * Autorização por papel no servidor (sprint B6).
 *
 * O front já esconde o painel para quem não é `admin` (`RequireAdmin`), mas isso é apenas
 * conveniência de interface: **a decisão precisa ser do servidor**, porque qualquer
 * cliente pode chamar a API diretamente. Este módulo é a fonte da verdade do `403`.
 *
 * A checagem usa o access token assinado (mesmo mecanismo de `server/lib/auth.ts`) e
 * confere o papel **no banco** — o papel do token não é usado, porque o token é emitido
 * no login e uma promoção de papel não poderia ser refletida até o próximo login.
 */

/** Membro autenticado, com o papel conferido no banco. */
export interface Actor {
  id: string
  name: string
  role: MemberRole
}

/** Resultado da autorização: o ator ou a resposta de erro pronta para ser devolvida. */
export type Authorization = { ok: true; actor: Actor } | { ok: false; response: Response }

/**
 * Alias histórico do resultado da autorização.
 *
 * A sprint B6 só tinha `requireAdmin`; a B7.3 passou a ter mais de um perfil de
 * acesso (`requireOrganizer`), e o nome antigo continua valendo para o painel.
 */
export type AdminAuthorization = Authorization

/** Alias histórico do ator (o painel administrativo usa este tipo). */
export type AdminActor = Actor

/** Linha de `members` usada na checagem de papel. */
interface ActorRow {
  id: string
  name: string
  role: string
}

/** Papéis reconhecidos pelo contrato (`MemberRole`). */
export const MEMBER_ROLES: readonly MemberRole[] = ['militante', 'coordenador', 'admin']

/** Extrai o token de acesso do cabeçalho `Authorization: Bearer ...`. */
export function bearerToken(context: RouteContext): string | null {
  const header = context.request.headers.get('authorization') ?? ''
  if (!header.startsWith('Bearer ')) return null
  const token = header.slice('Bearer '.length).trim()
  return token.length > 0 ? token : null
}

/**
 * Exige uma sessão válida **e** um dos papéis informados.
 *
 * - `401` quando não há token, o token é inválido/expirado ou a sessão não existe mais.
 * - `403` quando o membro está autenticado mas o papel não permite a operação.
 */
export async function requireRoles(
  context: RouteContext,
  allowed: readonly MemberRole[],
): Promise<Authorization> {
  const token = bearerToken(context)
  if (!token) {
    return {
      ok: false,
      response: json(
        { message: 'Token de acesso não informado.', code: 'missing_access_token' },
        401,
      ),
    }
  }

  const memberId = validateAccessToken(token)
  if (!memberId) {
    return {
      ok: false,
      response: json(
        { message: 'Token de acesso inválido ou expirado.', code: 'invalid_access_token' },
        401,
      ),
    }
  }

  const rows = await query<ActorRow>(
    `SELECT id, name, role
       FROM members
      WHERE id = $1
        AND deleted_at IS NULL`,
    [memberId],
  )

  const row = rows[0]
  if (!row) {
    return {
      ok: false,
      response: json({ message: 'Sessão inválida.', code: 'session_not_found' }, 401),
    }
  }

  if (!allowed.includes(row.role as MemberRole)) {
    return {
      ok: false,
      response: json({ message: 'Você não tem permissão para esta ação.', code: 'forbidden' }, 403),
    }
  }

  return { ok: true, actor: { id: row.id, name: row.name, role: row.role as MemberRole } }
}

/**
 * Exige uma sessão válida **e** papel `admin`.
 *
 * - `401` quando não há token, o token é inválido/expirado ou a sessão não existe mais.
 * - `403` quando o membro está autenticado mas o papel não permite a operação.
 */
export async function requireAdmin(context: RouteContext): Promise<AdminAuthorization> {
  return requireRoles(context, ['admin'])
}

/**
 * Exige uma sessão válida **e** papel de organização (`admin` ou `coordenador`).
 *
 * A gestão de eventos (criar, editar, cancelar e listar inscritos) é do grupo de
 * organização: o contrato descreve essas operações como "organização/admin" e prevê
 * `403` para quem não tem o papel. O `militante` comum organiza o dia a dia (confirma
 * presença, comenta, curte), mas não mexe nos eventos da campanha.
 */
export async function requireOrganizer(context: RouteContext): Promise<Authorization> {
  return requireRoles(context, ['admin', 'coordenador'])
}
