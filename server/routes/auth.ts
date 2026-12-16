import { parseEnv } from '../lib/env.js'
import { carregarInterests } from './members.js'
import { json, noContent, validationErrorResponse } from '../lib/http.js'
import type { RouteContext } from '../lib/types.js'
import {
  REFRESH_TOKEN_TTL_MS,
  buildRefreshTokenCookie,
  clearRefreshTokenCookie,
  createAccessToken,
  generateToken,
  getCookie,
  hashPassword,
  hashToken,
  validateAccessToken,
  verifyPassword,
} from '../lib/auth.js'
import { query } from '../lib/db.js'
import { logger } from '../lib/logger.js'

/** Campos obrigatórios de login. */
interface LoginBody {
  email: string
  password: string
}

/** Campos obrigatórios de cadastro. */
interface RegisterBody {
  name: string
  email: string
  password: string
  consent: boolean
  city?: string
  state?: string
}

/** Membro do banco mapeado para o tipo de domínio. */
interface MemberRow {
  id: string
  name: string
  email: string
  role: string
  city: string
  state: string
  avatar_url: string | null
  lat: number | null
  lng: number | null
  map_precision: string
  engagement_points: number
  bio: string | null
  joined_at: Date
  onboarding_completed: boolean
  password_hash: string | null
  instagram_url: string | null
  facebook_url: string | null
  x_url: string | null
  linkedin_url: string | null
}

/** Resultado da busca de membro por email. */
type MemberResult = { member: MemberRow; passwordHash: string | null } | null

/** Resposta de sessão no formato do contrato. */
interface SessionBody {
  token: string
  member: {
    id: string
    name: string
    email: string
    role: string
    city: string
    state: string
    // Opcionais do contrato (`Member`): a chave é OMITIDA quando vazia.
    avatarUrl?: string
    lat: number
    lng: number
    mapPrecision: string
    engagementPoints: number
    bio?: string
    joinedAt: string
    onboardingCompleted: boolean
    /** F1 — perfis sociais públicos (URLs https validadas pela API). */
    socialLinks?: {
      instagram?: string
      facebook?: string
      x?: string
      linkedin?: string
    }
    /** F2 — áreas de interesse do militante (slugs do catálogo). */
    interests?: string[]
  }
}

/**
 * Valida o corpo de login e retorna os campos normalizados.
 */
function validateLoginBody(body: unknown): LoginBody {
  if (!body || typeof body !== 'object') {
    throw new Error('Corpo da requisição inválido.')
  }
  const { email, password } = body as Record<string, unknown>
  if (typeof email !== 'string' || !email.includes('@')) {
    throw new Error('E-mail inválido.')
  }
  if (typeof password !== 'string' || password.length < 6) {
    throw new Error('A senha deve ter pelo menos 6 caracteres.')
  }
  return { email: email.toLowerCase().trim(), password }
}

/**
 * Valida o corpo de cadastro e retorna os campos normalizados.
 */
function validateRegisterBody(body: unknown): RegisterBody {
  if (!body || typeof body !== 'object') {
    throw new Error('Corpo da requisição inválido.')
  }
  const { name, email, password, consent } = body as Record<string, unknown>
  if (typeof name !== 'string' || name.trim().length < 3) {
    throw new Error('O nome deve ter pelo menos 3 caracteres.')
  }
  if (typeof email !== 'string' || !email.includes('@')) {
    throw new Error('E-mail inválido.')
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('A senha deve ter pelo menos 8 caracteres.')
  }
  if (consent !== true) {
    throw new Error('É necessário aceitar a política de privacidade (LGPD).')
  }
  return {
    name: name.trim(),
    email: email.toLowerCase().trim(),
    password,
    consent: true,
  }
}

/**
 * Mapeia uma linha da tabela `members` para o corpo de resposta `Session`.
 *
 * `avatarUrl` e `bio` são **opcionais** no contrato (`Member`): sem valor a chave
 * é omitida, nunca `null` — `null` viola o schema (`type: string`) e o
 * `memberSchema` do front (`z.string().optional()`) rejeitaria o login/revalidação
 * de sessão de quem não tem foto nem bio.
 */
function mapMemberToSessionBody(row: MemberRow): SessionBody['member'] {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    city: row.city,
    state: row.state,
    avatarUrl: row.avatar_url ?? undefined,
    lat: row.lat ?? 0,
    lng: row.lng ?? 0,
    mapPrecision: row.map_precision,
    engagementPoints: row.engagement_points,
    bio: row.bio ?? undefined,
    joinedAt: row.joined_at.toISOString(),
    onboardingCompleted: row.onboarding_completed,
    ...serializeSocialLinksAuth(row),
  }
}

/** F1 — URLs sociais do militante na sessão (chave omitida quando nenhuma informada). */
function serializeSocialLinksAuth(row: MemberRow): {
  socialLinks?: { instagram?: string; facebook?: string; x?: string; linkedin?: string }
} {
  const socialLinks = {
    ...(row.instagram_url ? { instagram: row.instagram_url } : {}),
    ...(row.facebook_url ? { facebook: row.facebook_url } : {}),
    ...(row.x_url ? { x: row.x_url } : {}),
    ...(row.linkedin_url ? { linkedin: row.linkedin_url } : {}),
  }
  return Object.keys(socialLinks).length > 0 ? { socialLinks } : {}
}

/**
 * Busca o membro pelo e-mail e devolve também o hash de senha.
 */
async function findMemberByEmail(email: string): Promise<MemberResult> {
  const rows = await query<MemberRow>(
    `SELECT id, name, email, role, city, state, avatar_url, lat, lng,
            map_precision, engagement_points, bio, joined_at,
            onboarding_completed, password_hash,
            instagram_url, facebook_url, x_url, linkedin_url
       FROM members
       WHERE email = $1
         AND deleted_at IS NULL`,
    [email],
  )
  if (rows.length === 0) return null
  const row = rows[0]
  return { member: row, passwordHash: row.password_hash }
}

/**
 * Registra uma tentativa de login (sucesso ou falha) para rate limiting.
 */
async function recordLoginAttempt(email: string, success: boolean, ip?: string): Promise<void> {
  await query(
    `INSERT INTO login_attempts (id, email, ip, success)
     VALUES ($1, $2, $3, $4)`,
    [generateToken(), email, ip ?? null, success],
  )
}

/**
 * Conta tentativas de login falhas para o e-mail na janela de rate limiting.
 */
async function countFailedLoginAttempts(email: string): Promise<number> {
  const rows = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
       FROM login_attempts
      WHERE email = $1
        AND success = false
        AND created_at > NOW() - INTERVAL '15 minutes'`,
    [email],
  )
  return Number(rows[0]?.count ?? 0)
}

/**
 * Cria uma sessão de refresh no banco e devolve o token em texto plano + família.
 */
async function createRefreshSession(
  memberId: string,
  userAgent?: string,
  ip?: string,
): Promise<{ token: string; familyId: string }> {
  const token = generateToken()
  const familyId = generateToken()
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString()
  await query(
    `INSERT INTO refresh_sessions (id, member_id, family_id, token_hash, expires_at, user_agent, ip)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [generateToken(), memberId, familyId, hashToken(token), expiresAt, userAgent ?? null, ip ?? null],
  )
  return { token, familyId }
}

/**
 * Busca uma sessão de refresh ativa pelo token (não revogada e não expirada).
 */
async function findActiveRefreshSession(token: string): Promise<{
  id: string
  memberId: string
  familyId: string
} | null> {
  const rows = await query<{ id: string; member_id: string; family_id: string }>(
    `SELECT id, member_id, family_id
       FROM refresh_sessions
      WHERE token_hash = $1
        AND revoked_at IS NULL
        AND expires_at > NOW()`,
    [hashToken(token)],
  )
  if (rows.length === 0) return null
  return { id: rows[0].id, memberId: rows[0].member_id, familyId: rows[0].family_id }
}

/**
 * Rotaciona a sessão de refresh: revoga a atual e cria uma nova na mesma família.
 * A revogação e a criação ocorrem em sequência; a integridade da família é preservada
 * porque o novo token herda o mesmo `family_id` do anterior.
 */
async function rotateRefreshSession(
  oldToken: string,
  userAgent?: string,
  ip?: string,
): Promise<{ token: string; familyId: string; memberId: string }> {
  const current = await findActiveRefreshSession(oldToken)
  if (!current) {
    throw new Error('Sessão de refresh inválida ou expirada.')
  }

  await revokeRefreshSessionById(current.id)
  const { token, familyId } = await createRefreshSession(current.memberId, userAgent, ip)
  return { token, familyId, memberId: current.memberId }
}

/**
 * Revoga uma sessão de refresh pelo identificador interno (define `revoked_at`).
 */
async function revokeRefreshSessionById(id: string): Promise<void> {
  await query(
    `UPDATE refresh_sessions
       SET revoked_at = NOW()
     WHERE id = $1
       AND revoked_at IS NULL`,
    [id],
  )
}

/**
 * Revoga a sessão de refresh pelo token (define `revoked_at`).
 */
async function revokeRefreshSessionByToken(token: string): Promise<void> {
  await query(
    `UPDATE refresh_sessions
       SET revoked_at = NOW()
     WHERE token_hash = $1
       AND revoked_at IS NULL`,
    [hashToken(token)],
  )
}

/**
 * Envia e-mail de boas-vindas/confirmação via Resend, se a chave estiver configurada.
 * Nunca falha o cadastro: somente avisa no log quando não é possível enviar.
 */
async function sendWelcomeEmail(email: string, name: string): Promise<void> {
  const env = parseEnv()
  if (!env.ok || !env.env.RESEND_API_KEY) {
    logger.info('auth.register.email.skip', { reason: 'RESEND_API_KEY não configurada', email })
    return
  }
  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.env.EMAIL_FROM ?? 'contato@lulafreire.com.br',
        to: [email],
        subject: 'Bem-vindo à Militância Conectada',
        html: `<p>Olá, <strong>${name}</strong>! Sua conta foi criada com sucesso.</p>`,
      }),
    })
    logger.info('auth.register.email.sent', { email })
  } catch (error) {
    logger.warn('auth.register.email.failed', {
      email,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Constrói o corpo de resposta `Session` com access token e dados do membro.
 */
function buildSessionBody(memberRow: MemberRow): SessionBody {
  return {
    token: createAccessToken(memberRow.id),
    member: mapMemberToSessionBody(memberRow),
  }
}

/**
 * F2 — corpo de sessão com os interesses do militante carregados (uma consulta
 * extra por sessão; o onboarding reidrata a seleção a partir daqui).
 */
async function buildSessionBodyComInteresses(memberRow: MemberRow): Promise<SessionBody> {
  const base = buildSessionBody(memberRow)
  const mapa = await carregarInterests([memberRow.id])
  const interests = mapa.get(memberRow.id)
  return {
    ...base,
    member: { ...base.member, ...(interests && interests.length > 0 ? { interests } : {}) },
  }
}

/**
 * `POST /auth/login` — autentica o militante e inicia a sessão.
 */
export async function loginHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  let body: LoginBody
  try {
    body = validateLoginBody(context.body)
  } catch (error) {
    return validationErrorResponse(
      error instanceof Error ? error.message : 'Corpo da requisição inválido.',
    )
  }

  const ip = context.request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  const userAgent = context.request.headers.get('user-agent') ?? undefined

  const failed = await countFailedLoginAttempts(body.email)
  if (failed >= 5) {
    logger.warn('auth.login.blocked', { email: body.email, ip, userAgent })
    return json(
      {
        message: 'Muitas tentativas de login. Tente novamente em 15 minutos.',
        code: 'too_many_attempts',
      },
      429,
    )
  }

  const result = await findMemberByEmail(body.email)
  if (!result) {
    await recordLoginAttempt(body.email, false, ip)
    logger.warn('auth.login.member_not_found', { email: body.email, ip, userAgent })
    return json({ message: 'E-mail ou senha inválidos.', code: 'invalid_credentials' }, 401)
  }

  const passwordOk = result.passwordHash
    ? await verifyPassword(body.password, result.passwordHash)
    : false
  if (!passwordOk) {
    await recordLoginAttempt(body.email, false, ip)
    logger.warn('auth.login.password_mismatch', { email: body.email, ip, userAgent })
    return json({ message: 'E-mail ou senha inválidos.', code: 'invalid_credentials' }, 401)
  }

  await recordLoginAttempt(body.email, true, ip)
  const { token, familyId } = await createRefreshSession(result.member.id, userAgent, ip)
  logger.info('auth.login.success', {
    email: body.email,
    memberId: result.member.id,
    familyId,
    ip,
    userAgent,
  })

  return json(
    await buildSessionBodyComInteresses(result.member),
    200,
    { 'Set-Cookie': buildRefreshTokenCookie(token) },
  )
}

/**
 * `POST /auth/logout` — encerra a sessão e invalida o refresh token.
 */
export async function logoutHandler(context: RouteContext): Promise<Response> {
  const token = getCookie(context.request, 'refresh_token')
  if (token) {
    await revokeRefreshSessionByToken(token)
    logger.info('auth.logout.success', { hasToken: true })
  }
  return noContent({ 'Set-Cookie': clearRefreshTokenCookie() })
}

/**
 * `POST /auth/refresh` — renova o access token a partir do cookie de refresh.
 */
export async function refreshHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  const token = getCookie(context.request, 'refresh_token')
  if (!token) {
    return json({ message: 'Cookie de refresh não encontrado.', code: 'missing_refresh_token' }, 401)
  }

  const userAgent = context.request.headers.get('user-agent') ?? undefined
  const ip = context.request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()

  let rotated: { token: string; familyId: string; memberId: string }
  try {
    rotated = await rotateRefreshSession(token, userAgent, ip)
  } catch (error) {
    logger.warn('auth.refresh.failed', {
      error: error instanceof Error ? error.message : String(error),
      ip,
      userAgent,
    })
    return json(
      { message: 'Sessão de refresh inválida ou expirada.', code: 'invalid_refresh_token' },
      401,
    )
  }

  // `findMemberByEmail` filtra por e-mail; precisamos buscar pelo ID. Busca direta:
  const memberRows = await query<MemberRow>(
    `SELECT id, name, email, role, city, state, avatar_url, lat, lng,
            map_precision, engagement_points, bio, joined_at,
            onboarding_completed, password_hash,
            instagram_url, facebook_url, x_url, linkedin_url
       FROM members
       WHERE id = $1
         AND deleted_at IS NULL`,
    [rotated.memberId],
  )
  if (memberRows.length === 0) {
    return json({ message: 'Membro não encontrado.', code: 'member_not_found' }, 401)
  }

  logger.info('auth.refresh.success', {
    memberId: rotated.memberId,
    familyId: rotated.familyId,
    ip,
    userAgent,
  })

  return json(
    await buildSessionBodyComInteresses(memberRows[0]),
    200,
    { 'Set-Cookie': buildRefreshTokenCookie(rotated.token) },
  )
}

/**
 * `GET /auth/me` — revalida a sessão e devolve o militante logado.
 *
 * O corpo é `Member`, conforme o contrato (diferente de login/refresh, que
 * devolvem `Session`): o front faz `memberSchema.parse(data)` direto no corpo.
 */
export async function getCurrentMemberHandler(context: RouteContext): Promise<Response> {
  const authHeader = context.request.headers.get('authorization') ?? ''
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  if (!bearer) {
    return json({ message: 'Token de acesso não informado.', code: 'missing_access_token' }, 401)
  }

  const memberId = validateAccessToken(bearer)
  if (!memberId) {
    return json({ message: 'Token de acesso inválido ou expirado.', code: 'invalid_access_token' }, 401)
  }

  const rows = await query<MemberRow>(
    `SELECT id, name, email, role, city, state, avatar_url, lat, lng,
            map_precision, engagement_points, bio, joined_at,
            onboarding_completed, password_hash,
            instagram_url, facebook_url, x_url, linkedin_url
       FROM members
       WHERE id = $1
         AND deleted_at IS NULL`,
    [memberId],
  )
  if (rows.length === 0) {
    return json({ message: 'Membro não encontrado.', code: 'member_not_found' }, 401)
  }

  logger.info('auth.me.success', { memberId })
  const base = mapMemberToSessionBody(rows[0])
  const mapa = await carregarInterests([memberId])
  const interests = mapa.get(memberId)
  return json(
    { ...base, ...(interests && interests.length > 0 ? { interests } : {}) },
    200,
  )
}

/**
 * `POST /auth/register` — cadastra um novo militante e inicia a sessão.
 */
export async function registerHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  let body: RegisterBody
  try {
    body = validateRegisterBody(context.body)
  } catch (error) {
    return validationErrorResponse(
      error instanceof Error ? error.message : 'Corpo da requisição inválido.',
    )
  }

  const existing = await query<{ id: string }>(
    `SELECT id FROM members WHERE email = $1`,
    [body.email],
  )
  if (existing.length > 0) {
    return json(
      { message: 'E-mail já cadastrado.', code: 'email_already_registered' },
      409,
    )
  }

  const passwordHash = await hashPassword(body.password)
  const memberId = generateToken()
  const now = new Date().toISOString()
  await query(
    `INSERT INTO members (id, name, email, password_hash, role, city, state,
             map_precision, engagement_points, joined_at, onboarding_completed,
             created_at, updated_at)
     VALUES ($1, $2, $3, $4, 'militante', $5, $6, 'district', 0, $7, false, $7, $7)`,
    [memberId, body.name, body.email, passwordHash, body.city ?? '', body.state ?? 'SP', now],
  )

  await sendWelcomeEmail(body.email, body.name)

  const { token } = await createRefreshSession(memberId)
  logger.info('auth.register.success', { email: body.email, memberId })

  const memberRow: MemberRow = {
    id: memberId,
    name: body.name,
    email: body.email,
    role: 'militante',
    city: body.city ?? '',
    state: body.state ?? 'SP',
    avatar_url: null,
    lat: null,
    lng: null,
    map_precision: 'district',
    engagement_points: 0,
    bio: null,
    instagram_url: null,
    facebook_url: null,
    x_url: null,
    linkedin_url: null,
    joined_at: new Date(now),
    onboarding_completed: false,
    password_hash: passwordHash,
  }

  return json(
    buildSessionBody(memberRow),
    201,
    { 'Set-Cookie': buildRefreshTokenCookie(token) },
  )
}

/**
 * Valida o corpo de solicitação de reset de senha.
 */
function validatePasswordResetRequestBody(body: unknown): { email: string } {
  if (!body || typeof body !== 'object') {
    throw new Error('Corpo da requisição inválido.')
  }
  const { email } = body as Record<string, unknown>
  if (typeof email !== 'string' || !email.includes('@')) {
    throw new Error('E-mail inválido.')
  }
  return { email: email.toLowerCase().trim() }
}

/**
 * Valida o corpo de confirmação de reset de senha.
 */
function validatePasswordResetConfirmBody(body: unknown): {
  token: string
  password: string
} {
  if (!body || typeof body !== 'object') {
    throw new Error('Corpo da requisição inválido.')
  }
  const { token, password } = body as Record<string, unknown>
  if (typeof token !== 'string' || token.length < 10) {
    throw new Error('Token inválido.')
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('A senha deve ter pelo menos 8 caracteres.')
  }
  return { token, password }
}

/**
 * Valida o corpo de verificação de e-mail.
 */
function validateVerifyEmailBody(body: unknown): { token: string } {
  if (!body || typeof body !== 'object') {
    throw new Error('Corpo da requisição inválido.')
  }
  const { token } = body as Record<string, unknown>
  if (typeof token !== 'string' || token.length < 10) {
    throw new Error('Token inválido.')
  }
  return { token }
}

/**
 * Busca um token de reset de senha ativo (não usado e não expirado).
 */
async function findActivePasswordResetToken(
  token: string,
): Promise<{ id: string; memberId: string } | null> {
  const rows = await query<{ id: string; member_id: string }>(
    `SELECT id, member_id
       FROM password_reset_tokens
      WHERE token_hash = $1
        AND used_at IS NULL
        AND expires_at > NOW()`,
    [hashToken(token)],
  )
  if (rows.length === 0) return null
  return { id: rows[0].id, memberId: rows[0].member_id }
}

/**
 * Busca um token de verificação de e-mail ativo (não usado e não expirado).
 */
async function findActiveEmailVerificationToken(
  token: string,
): Promise<{ id: string; memberId: string } | null> {
  const rows = await query<{ id: string; member_id: string }>(
    `SELECT id, member_id
       FROM email_verification_tokens
      WHERE token_hash = $1
        AND used_at IS NULL
        AND expires_at > NOW()`,
    [hashToken(token)],
  )
  if (rows.length === 0) return null
  return { id: rows[0].id, memberId: rows[0].member_id }
}

/**
 * Marca um token como usado (define `used_at`).
 */
async function markPasswordResetTokenAsUsed(tokenId: string): Promise<void> {
  await query(
    `UPDATE password_reset_tokens
       SET used_at = NOW()
     WHERE id = $1
       AND used_at IS NULL`,
    [tokenId],
  )
}

/**
 * Marca um token de verificação de e-mail como usado (define `used_at`).
 */
async function markEmailVerificationTokenAsUsed(tokenId: string): Promise<void> {
  await query(
    `UPDATE email_verification_tokens
       SET used_at = NOW()
     WHERE id = $1
       AND used_at IS NULL`,
    [tokenId],
  )
}

/**
 * Envia e-mail de reset de senha via Resend.
 */
async function sendPasswordResetEmail(email: string, token: string): Promise<void> {
  const env = parseEnv()
  if (!env.ok || !env.env.RESEND_API_KEY) {
    logger.info('auth.password-reset.email.skip', {
      reason: 'RESEND_API_KEY não configurada',
      email,
    })
    return
  }
  try {
    const resetUrl = `https://militancia.lulafreire.com.br/reset-password?token=${token}`
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.env.EMAIL_FROM ?? 'contato@lulafreire.com.br',
        to: [email],
        subject: 'Redefinição de senha - Militância Conectada',
        html: `<p>Clique no link para redefinir sua senha: <a href="${resetUrl}">${resetUrl}</a></p><p>O link expira em 1 hora.</p>`,
      }),
    })
    logger.info('auth.password-reset.email.sent', { email })
  } catch (error) {
    logger.warn('auth.password-reset.email.failed', {
      email,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * `POST /auth/password-reset` — solicita redefinição de senha.
 * Resposta neutra (202): não revela se o e-mail está cadastrado.
 */
export async function requestPasswordResetHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  let body: { email: string }
  try {
    body = validatePasswordResetRequestBody(context.body)
  } catch (error) {
    return validationErrorResponse(
      error instanceof Error ? error.message : 'Corpo da requisição inválido.',
    )
  }

  const result = await findMemberByEmail(body.email)
  if (result) {
    const token = generateToken()
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString() // 1 hora
    await query(
      `INSERT INTO password_reset_tokens (id, member_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [generateToken(), result.member.id, hashToken(token), expiresAt],
    )
    await sendPasswordResetEmail(body.email, token)
  }

  // Resposta neutra: não revela se o e-mail existe.
  return json({ message: 'Solicitação aceita.' }, 202)
}

/**
 * `POST /auth/password-reset/confirm` — redefine a senha usando o token.
 */
export async function confirmPasswordResetHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  let body: { token: string; password: string }
  try {
    body = validatePasswordResetConfirmBody(context.body)
  } catch (error) {
    return validationErrorResponse(
      error instanceof Error ? error.message : 'Corpo da requisição inválido.',
    )
  }

  const tokenRecord = await findActivePasswordResetToken(body.token)
  if (!tokenRecord) {
    return json(
      { message: 'Token inválido ou expirado.', code: 'invalid_token' },
      400,
    )
  }

  const passwordHash = await hashPassword(body.password)
  await query(
    `UPDATE members
       SET password_hash = $1,
           updated_at = NOW()
     WHERE id = $2`,
    [passwordHash, tokenRecord.memberId],
  )
  await markPasswordResetTokenAsUsed(tokenRecord.id)

  logger.info('auth.password-reset.confirm.success', {
    memberId: tokenRecord.memberId,
  })

  return noContent()
}

/**
 * `POST /auth/verify-email` — confirma o e-mail do cadastro.
 */
export async function verifyEmailHandler(context: RouteContext): Promise<Response> {
  const env = parseEnv()
  if (!env.ok) {
    return json({ status: 'error', issues: env.issues }, 503)
  }

  let body: { token: string }
  try {
    body = validateVerifyEmailBody(context.body)
  } catch (error) {
    return validationErrorResponse(
      error instanceof Error ? error.message : 'Corpo da requisição inválido.',
    )
  }

  const tokenRecord = await findActiveEmailVerificationToken(body.token)
  if (!tokenRecord) {
    return json(
      { message: 'Token inválido ou expirado.', code: 'invalid_token' },
      400,
    )
  }

  await query(
    `UPDATE members
       SET email_verified_at = NOW(),
           updated_at = NOW()
     WHERE id = $1`,
    [tokenRecord.memberId],
  )
  await markEmailVerificationTokenAsUsed(tokenRecord.id)

  logger.info('auth.verify-email.success', {
    memberId: tokenRecord.memberId,
  })

  return noContent()
}
