// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  ACCESS_TOKEN_TTL_MS,
  REFRESH_TOKEN_TTL_MS,
  buildRefreshTokenCookie,
  clearRefreshTokenCookie,
  createAccessToken,
  generateToken,
  hashPassword,
  hashToken,
  validateAccessToken,
  verifyPassword,
} from './auth.js'

describe('camada de auth', () => {
  describe('generateToken', () => {
    it('devolve uma string hex de 64 caracteres', () => {
      const token = generateToken()
      expect(token).toMatch(/^[0-9a-f]{64}$/)
    })

    it('devolve valores diferentes em chamadas sucessivas', () => {
      expect(generateToken()).not.toBe(generateToken())
    })
  })

  describe('hashToken', () => {
    it('devolve um SHA-256 hex de 64 caracteres', () => {
      const hash = hashToken('qualquer-token')
      expect(hash).toMatch(/^[0-9a-f]{64}$/)
    })

    it('é determinístico', () => {
      expect(hashToken('mesmo')).toBe(hashToken('mesmo'))
    })
  })

  describe('hashPassword / verifyPassword', () => {
    it('aceita uma senha válida', async () => {
      const hash = await hashPassword('MinhaSenha123')
      expect(hash).toMatch(/^\$scrypt\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/)
      expect(await verifyPassword('MinhaSenha123', hash)).toBe(true)
    })

    it('rejeita uma senha errada', async () => {
      const hash = await hashPassword('senha-correta')
      expect(await verifyPassword('senha-errada', hash)).toBe(false)
    })

    it('rejeita um hash com formato inválido', async () => {
      expect(await verifyPassword('qualquer', 'formato-invalido')).toBe(false)
      expect(await verifyPassword('qualquer', '$bcrypt$x$y')).toBe(false)
    })
  })

  describe('createAccessToken / validateAccessToken', () => {
    it('cria e valida um token', () => {
      const token = createAccessToken('membro-123')
      expect(typeof token).toBe('string')
      expect(token.split('.')).toHaveLength(3)
      expect(validateAccessToken(token)).toBe('membro-123')
    })

    it('rejeita tokens malformados', () => {
      expect(validateAccessToken('a.b.c')).toBe(null)
      expect(validateAccessToken('')).toBe(null)
      expect(validateAccessToken('só.duas.partes')).toBe(null)
      expect(validateAccessToken('qualquer.coisa.aqui')).toBe(null)
    })
  })

  describe('constantes de TTL', () => {
    it('access token dura 15 minutos', () => {
      expect(ACCESS_TOKEN_TTL_MS).toBe(15 * 60 * 1000)
    })

    it('refresh token dura 30 dias', () => {
      expect(REFRESH_TOKEN_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000)
    })
  })

  describe('buildRefreshTokenCookie / clearRefreshTokenCookie', () => {
    it('constroi um cookie com HttpOnly, Secure e SameSite=Lax', () => {
      const cookie = buildRefreshTokenCookie('token-abc')
      expect(cookie).toContain('refresh_token=token-abc')
      expect(cookie).toContain('HttpOnly')
      expect(cookie).toContain('Secure')
      expect(cookie).toContain('SameSite=Lax')
      expect(cookie).toContain('Path=/')
      expect(cookie).toMatch(/Max-Age=\d+/)
    })

    it('limpa o cookie com Max-Age=0', () => {
      const cookie = clearRefreshTokenCookie()
      expect(cookie).toContain('refresh_token=')
      expect(cookie).toContain('Max-Age=0')
      expect(cookie).toContain('HttpOnly')
      expect(cookie).toContain('Secure')
    })
  })
})
