import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

import { getEnv } from './env.js'

/** Algoritmo de hash usado para tokens armazenados no banco. */
const TOKEN_HASH_ALGORITHM = 'sha256'

/** Comprimento do token em bytes (32 bytes = 256 bits). */
const TOKEN_BYTES = 32

/** Comprimento do salt em bytes para hash de senha. */
const SALT_BYTES = 16

/** Parâmetros de custo do scrypt (mémoria, CPU e paralelismo). */
const SCRYPT_N = 2 ** 14
const SCRYPT_R = 8
const SCRYPT_P = 1
const SCRYPT_KEYLEN = 64

/** Duração do access token: 15 minutos. */
export const ACCESS_TOKEN_TTL_MS = 15 * 60 * 1000

/** Duração do refresh token: 30 dias. */
export const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000

/** Nome do cookie de refresh token. */
export const REFRESH_TOKEN_COOKIE = 'refresh_token'

/** Número máximo de tentativas de login falhas por janela. */
export const MAX_LOGIN_ATTEMPTS = 5

/** Janela de tentativas de login: 15 minutos. */
export const LOGIN_ATTEMPT_WINDOW_MS = 15 * 60 * 1000

/** Dados de um access token decodificado. */
export interface AccessTokenPayload {
  /** Identificador do membro. */
  sub: string
  /** Emissão (timestamp em segundos). */
  iat: number
  /** Expiração (timestamp em segundos). */
  exp: number
}

/**
 * Gera um token aleatório criptograficamente seguro (hex).
 * Usado para access tokens e refresh tokens.
 */
export function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString('hex')
}

/**
 * Faz o hash de um token (SHA-256 hex) para armazenamento no banco.
 * O token em texto plano nunca é gravado.
 */
export function hashToken(token: string): string {
  return createHash(TOKEN_HASH_ALGORITHM).update(token).digest('hex')
}

/**
 * Faz o hash de uma senha com scrypt + salt aleatório.
 * Retorna `$scrypt$salt$hash` (salt e hash em base64).
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES)
  const derived = scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  })
  return `$scrypt$${salt.toString('base64')}$${derived.toString('base64')}`
}

/**
 * Compara uma senha candidata com um hash armazenado.
 * Retorna `false` se o hash não estiver no formato esperado.
 */
export async function verifyPassword(
  candidate: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split('$')
  // Formato esperado: $scrypt$salt$hash -> ['', 'scrypt', salt, hash]
  if (parts.length !== 4 || parts[0] !== '' || parts[1] !== 'scrypt') return false
  const [, , saltB64, hashB64] = parts
  try {
    const salt = Buffer.from(saltB64, 'base64')
    const expected = Buffer.from(hashB64, 'base64')
    const derived = scryptSync(candidate, salt, expected.length, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
    })
    if (derived.length !== expected.length) return false
    return timingSafeEqual(derived, expected)
  } catch {
    return false
  }
}

/**
 * Assina um objeto com HMAC-SHA256 usando `SESSION_SECRET`.
 * Retorna a assinatura em base64url sem padding.
 */
export function sign(payload: string): string {
  const { SESSION_SECRET } = getEnv()
  return createHash('sha256')
    .update(SESSION_SECRET + payload)
    .digest('base64url')
    .replace(/=+$/, '')
}

/**
 * Codifica um objeto em base64url sem padding (parte do JWT).
 */
export function base64url(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj)).toString('base64url').replace(/=+$/, '')
}

/**
 * Cria um access token assinado (HS256 simplificado) contendo o identificador do
 * membro e a data de expiração. Não requer persistência: a validação recria a
 * assinatura e confere a expiração.
 */
export function createAccessToken(memberId: string): string {
  const now = Math.floor(Date.now() / 1000)
  const header = base64url({ alg: 'HS256', typ: 'JWT' })
  const payload = base64url({ sub: memberId, iat: now, exp: now + ACCESS_TOKEN_TTL_MS / 1000 })
  const signature = sign(`${header}.${payload}`)
  return `${header}.${payload}.${signature}`
}

/**
 * Valida um access token e devolve o identificador do membro, ou `null` se inválido
 * ou expirado.
 */
export function validateAccessToken(token: string): string | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [headerB64, payloadB64, signature] = parts
  const expected = sign(`${headerB64}.${payloadB64}`)
  const expectedBuf = Buffer.from(expected, 'base64url')
  const signatureBuf = Buffer.from(signature, 'base64url')
  if (expectedBuf.length !== signatureBuf.length) return null
  if (!timingSafeEqual(expectedBuf, signatureBuf)) return null

  let payload: AccessTokenPayload
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as AccessTokenPayload
  } catch {
    return null
  }

  if (typeof payload.exp !== 'number' || Date.now() / 1000 > payload.exp) return null
  if (typeof payload.sub !== 'string' || payload.sub.length === 0) return null
  return payload.sub
}

/**
 * Extrai o valor de um cookie da requisição pelo nome.
 */
export function getCookie(request: Request, name: string): string | undefined {
  const cookie = request.headers.get('cookie')
  if (!cookie) return undefined
  const match = cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${name}=`))
  if (!match) return undefined
  return match.slice(name.length + 1)
}

/**
 * Constrói o cabeçalho `Set-Cookie` para o refresh token.
 */
export function buildRefreshTokenCookie(
  token: string,
  options: { maxAge?: number; path?: string; domain?: string } = {},
): string {
  const { maxAge = REFRESH_TOKEN_TTL_MS / 1000, path = '/', domain } = options
  const parts = [
    `${REFRESH_TOKEN_COOKIE}=${token}`,
    `Path=${path}`,
    `Max-Age=${maxAge}`,
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
  ]
  if (domain) parts.push(`Domain=${domain}`)
  return parts.join('; ')
}

/**
 * Constrói o cabeçalho `Set-Cookie` para limpar o refresh token.
 */
export function clearRefreshTokenCookie(options: { path?: string; domain?: string } = {}): string {
  const { path = '/', domain } = options
  const parts = [
    `${REFRESH_TOKEN_COOKIE}=`,
    `Path=${path}`,
    'Max-Age=0',
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
  ]
  if (domain) parts.push(`Domain=${domain}`)
  return parts.join('; ')
}
