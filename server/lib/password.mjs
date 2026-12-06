// Hash de senha (scrypt + salt) da API.
//
// Módulo `.mjs` (e não `.ts`) para ser importado tanto pelo código do servidor
// (que é compilado pela Vercel) quanto pelo *seed* (`scripts/seed.ts`), que roda
// direto no Node e precisa gravar a senha das contas de demonstração.
//
// O formato gerado é `$scrypt$<salt em base64>$<hash em base64>`: o salt é
// aleatório a cada execução, então dois hashes da mesma senha nunca coincidem.

import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

/** Parâmetros de custo do scrypt (memória, CPU e paralelismo). */
export const SCRYPT_N = 2 ** 14
export const SCRYPT_R = 8
export const SCRYPT_P = 1
export const SCRYPT_KEYLEN = 64

/** Comprimento do salt em bytes. */
export const SALT_BYTES = 16

/**
 * Faz o hash de uma senha com scrypt + salt aleatório.
 * Retorna `$scrypt$salt$hash` (salt e hash em base64).
 *
 * @param {string} password Senha em texto plano.
 * @returns {string}
 */
export function hashPassword(password) {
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
 *
 * @param {string} candidate Senha candidata.
 * @param {string} storedHash Hash no formato `$scrypt$salt$hash`.
 * @returns {boolean}
 */
export function verifyPassword(candidate, storedHash) {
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
