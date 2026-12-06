/**
 * Hash de senha (scrypt + salt) da API.
 *
 * Módulo `.mjs` (e não `.ts`) para ser importado tanto pelo código do servidor
 * (que é compilado pela Vercel) quanto pelo *seed* (`scripts/seed.ts`), que roda
 * direto no Node e precisa gravar a senha das contas de demonstração.
 */

/** Parâmetros de custo do scrypt (memória, CPU e paralelismo). */
export const SCRYPT_N: number
export const SCRYPT_R: number
export const SCRYPT_P: number
export const SCRYPT_KEYLEN: number

/** Comprimento do salt em bytes. */
export const SALT_BYTES: number

/**
 * Faz o hash de uma senha com scrypt + salt aleatório.
 * Retorna `$scrypt$salt$hash` (salt e hash em base64).
 */
export function hashPassword(password: string): string

/**
 * Compara uma senha candidata com um hash armazenado.
 * Retorna `false` se o hash não estiver no formato esperado.
 */
export function verifyPassword(candidate: string, storedHash: string): boolean
