// @vitest-environment node
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  loginHandler,
  logoutHandler,
  refreshHandler,
  getCurrentMemberHandler,
  registerHandler,
  requestPasswordResetHandler,
  confirmPasswordResetHandler,
  verifyEmailHandler,
} from './auth.js'
import { createAccessToken } from '../lib/auth.js'
import { query } from '../lib/db.js'
import type { RouteContext } from '../lib/types.js'

const SESSION_SECRET = 'teste-de-sessao-com-mais-de-32-caracteres'

vi.mock('../lib/env.js', () => ({
  parseEnv: vi.fn(() => ({
    ok: true,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      DATABASE_URL: 'postgresql://u:p@host/db?sslmode=verify-full',
      RESEND_API_KEY: 're_test_1234567890abcdef',
      EMAIL_FROM: 'contato@lulafreire.com.br',
      SESSION_SECRET,
    },
  })),
  getEnv: vi.fn(() => ({
    NODE_ENV: 'test',
    LOG_LEVEL: 'error',
    DATABASE_URL: 'postgresql://u:p@host/db?sslmode=verify-full',
    RESEND_API_KEY: 're_test_1234567890abcdef',
    EMAIL_FROM: 'contato@lulafreire.com.br',
    SESSION_SECRET,
  })),
}))

vi.mock('../lib/db.js', () => ({
  query: vi.fn(),
}))

interface LoginSuccessBody {
  token: string
  member: {
    id: string
    name: string
    email: string
    role: string
    city: string
    state: string
    avatarUrl?: string
    lat: number
    lng: number
    mapPrecision: string
    engagementPoints: number
    bio?: string
    joinedAt: string
    onboardingCompleted: boolean
  }
}

interface ErrorBody {
  message: string
  code: string
}

/** Corpo de `GET /auth/me` — o contrato define `Member`, não `Session`. */
type MemberBody = LoginSuccessBody['member']

function makeContext(overrides: {
  method?: string
  url?: string
  headers?: Record<string, string>
  body?: Record<string, unknown>
} = {}): RouteContext {
  const method = overrides.method ?? 'POST'
  const url = new URL(overrides.url ?? 'http://localhost/api/auth/login')
  const headers = new Headers(overrides.headers ?? {})
  const request = new Request(url.toString(), { method, headers })
  return {
    request,
    url,
    path: url.pathname.replace(/^\/api/, ''),
    params: {},
    body: overrides.body,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

afterEach(() => {
  vi.restoreAllMocks()
})

function memberRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'm1',
    name: 'Ana Silva',
    email: 'ana@exemplo.com',
    role: 'militante',
    city: 'São Paulo',
    state: 'SP',
    avatar_url: null,
    lat: null,
    lng: null,
    map_precision: 'district',
    engagement_points: 0,
    bio: null,
    joined_at: new Date('2026-01-01T00:00:00Z'),
    onboarding_completed: false,
    password_hash: '$scrypt$abc$def',
    ...overrides,
  }
}

describe('rotas de auth', () => {
  describe('POST /auth/login', () => {
    it('retorna 200 com sessão e cookie de refresh quando as credenciais estão corretas', async () => {
      const { hashPassword } = await import('../lib/auth.js')
      const passwordHash = await hashPassword('senha123')
      vi.mocked(query).mockResolvedValueOnce([]) // countFailedLoginAttempts
      vi.mocked(query).mockResolvedValueOnce([memberRow({ password_hash: passwordHash })]) // findMemberByEmail

      const ctx = makeContext({
        body: { email: 'ana@exemplo.com', password: 'senha123' } as { email: string; password: string },
      })
      const res = await loginHandler(ctx)
      const body = (await res.json()) as LoginSuccessBody

      expect(res.status).toBe(200)
      expect(body.token).toBeDefined()
      expect(body.member.id).toBe('m1')
      // Opcionais vazios são OMITIDOS (nunca `null`): o `memberSchema` do front
      // (`z.string().optional()`) rejeitaria a sessão de quem não tem foto/bio.
      expect(body.member.avatarUrl).toBeUndefined()
      expect(body.member.bio).toBeUndefined()
      expect(res.headers.get('set-cookie')).toContain('HttpOnly')
      expect(res.headers.get('set-cookie')).toContain('Secure')
      expect(res.headers.get('set-cookie')).toContain('SameSite=Lax')
    })

    it('retorna 401 quando a senha está incorreta', async () => {
      const { hashPassword } = await import('../lib/auth.js')
      const passwordHash = await hashPassword('senha-correta')
      vi.mocked(query).mockResolvedValueOnce([]) // countFailedLoginAttempts
      vi.mocked(query).mockResolvedValueOnce([memberRow({ password_hash: passwordHash })]) // findMemberByEmail

      const ctx = makeContext({
        body: { email: 'ana@exemplo.com', password: 'senha-errada' },
      })
      const res = await loginHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(401)
      expect(body.code).toBe('invalid_credentials')
    })

    it('retorna 401 quando o membro não existe', async () => {
      vi.mocked(query).mockResolvedValueOnce([]) // countFailedLoginAttempts
      vi.mocked(query).mockResolvedValueOnce([]) // findMemberByEmail

      const ctx = makeContext({
        body: { email: 'naoexiste@exemplo.com', password: 'qualquer' },
      })
      const res = await loginHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(401)
      expect(body.code).toBe('invalid_credentials')
    })

    it('retorna 429 quando há muitas tentativas falhas', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ count: '5' }]) // countFailedLoginAttempts

      const ctx = makeContext({
        body: { email: 'bloqueado@exemplo.com', password: 'qualquer' },
      })
      const res = await loginHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(429)
      expect(body.code).toBe('too_many_attempts')
    })

    it('retorna 400 quando o corpo é inválido', async () => {
      const ctx = makeContext({
        body: { email: 'não-é-um-email', password: 'curto' },
      })
      const res = await loginHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })
  })

  describe('POST /auth/logout', () => {
    it('retorna 204 e limpa o cookie quando há refresh token', async () => {
      vi.mocked(query).mockResolvedValueOnce([]) // revokeRefreshSessionByToken

      const ctx = makeContext({
        headers: { cookie: 'refresh_token=um-token-qualquer' },
      })
      const res = await logoutHandler(ctx)

      expect(res.status).toBe(204)
      expect(res.headers.get('set-cookie')).toContain('Max-Age=0')
      expect(res.headers.get('set-cookie')).toContain('HttpOnly')
    })

    it('retorna 204 mesmo sem cookie de refresh', async () => {
      const ctx = makeContext()
      const res = await logoutHandler(ctx)

      expect(res.status).toBe(204)
      expect(res.headers.get('set-cookie')).toContain('Max-Age=0')
    })
  })

  describe('POST /auth/refresh', () => {
    it('retorna 200 com novo access token e cookie quando o refresh token é válido', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'rs1', member_id: 'm1', family_id: 'fam1' },
      ]) // findActiveRefreshSession
      vi.mocked(query).mockResolvedValueOnce([]) // revokeRefreshSessionById
      vi.mocked(query).mockResolvedValueOnce([]) // createRefreshSession
      vi.mocked(query).mockResolvedValue([memberRow({})]) // busca membro por ID (sempre)

      const ctx = makeContext({
        headers: { cookie: 'refresh_token=um-token-valido' },
      })
      const res = await refreshHandler(ctx)
      const body = (await res.json()) as LoginSuccessBody

      expect(res.status).toBe(200)
      expect(body.token).toBeDefined()
      expect(res.headers.get('set-cookie')).toContain('HttpOnly')
      expect(res.headers.get('set-cookie')).toContain('Secure')
    })

    it('retorna 401 quando não há cookie de refresh', async () => {
      const ctx = makeContext()
      const res = await refreshHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_refresh_token')
    })
  })

  describe('GET /auth/me', () => {
    it('retorna 200 com o membro quando o token de acesso é válido', async () => {
      const token = createAccessToken('m1')
      vi.mocked(query).mockResolvedValueOnce([memberRow({})])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/auth/me',
        headers: { authorization: `Bearer ${token}` },
      })
      const res = await getCurrentMemberHandler(ctx)
      const body = (await res.json()) as MemberBody

      expect(res.status).toBe(200)
      expect(body.id).toBe('m1')
      expect(body.email).toBe('ana@exemplo.com')
      // Diferente de login/refresh, não há token novo na resposta.
      expect(body).not.toHaveProperty('token')
      // Sem foto/bio a chave some do JSON — `null` quebraria o parse do front.
      expect(body.avatarUrl).toBeUndefined()
      expect(body.bio).toBeUndefined()
    })

    it('inclui avatarUrl e bio quando existem', async () => {
      const token = createAccessToken('m1')
      vi.mocked(query).mockResolvedValueOnce([
        memberRow({
          avatar_url: 'https://exemplo.com/foto.png',
          bio: 'Bio da Ana.',
        }),
      ])

      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/auth/me',
        headers: { authorization: `Bearer ${token}` },
      })
      const res = await getCurrentMemberHandler(ctx)
      const body = (await res.json()) as MemberBody

      expect(res.status).toBe(200)
      expect(body.avatarUrl).toBe('https://exemplo.com/foto.png')
      expect(body.bio).toBe('Bio da Ana.')
    })

    it('retorna 401 quando não há token de acesso', async () => {
      const ctx = makeContext({ method: 'GET', url: 'http://localhost/api/auth/me' })
      const res = await getCurrentMemberHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(401)
      expect(body.code).toBe('missing_access_token')
    })

    it('retorna 401 quando o token é inválido', async () => {
      const ctx = makeContext({
        method: 'GET',
        url: 'http://localhost/api/auth/me',
        headers: { authorization: 'Bearer token.invalido' },
      })
      const res = await getCurrentMemberHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(401)
      expect(body.code).toBe('invalid_access_token')
    })
  })

  describe('POST /auth/register', () => {
    it('retorna 201 com sessão e cookie quando o cadastro é válido', async () => {
      vi.mocked(query).mockResolvedValueOnce([]) // existing email check
      vi.mocked(query).mockResolvedValueOnce([]) // insert member

      const ctx = makeContext({
        body: {
          name: 'Ana Silva',
          email: 'ana@exemplo.com',
          password: 'senha123456',
          consent: true,
        },
      })
      const res = await registerHandler(ctx)
      const body = (await res.json()) as LoginSuccessBody

      expect(res.status).toBe(201)
      expect(body.token).toBeDefined()
      expect(body.member.email).toBe('ana@exemplo.com')
      expect(res.headers.get('set-cookie')).toContain('HttpOnly')
    })

    it('retorna 409 quando o e-mail já está cadastrado', async () => {
      vi.mocked(query).mockResolvedValueOnce([{ id: 'm1' }]) // existing email check

      const ctx = makeContext({
        body: {
          name: 'Ana Silva',
          email: 'ana@exemplo.com',
          password: 'senha123456',
          consent: true,
        },
      })
      const res = await registerHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(409)
      expect(body.code).toBe('email_already_registered')
    })

    it('retorna 400 quando o consentimento não é dado', async () => {
      const ctx = makeContext({
        body: {
          name: 'Ana Silva',
          email: 'ana@exemplo.com',
          password: 'senha123456',
          consent: false,
        },
      })
      const res = await registerHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })
  })

  describe('POST /auth/password-reset', () => {
    it('retorna 202 (neutro) quando o e-mail existe', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'm1', email: 'ana@exemplo.com' },
      ]) // findMemberByEmail
      vi.mocked(query).mockResolvedValueOnce([]) // INSERT password_reset_tokens

      const ctx = makeContext({
        body: { email: 'ana@exemplo.com' },
      })
      const res = await requestPasswordResetHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(202)
      expect(body.message).toContain('aceita')
    })

    it('retorna 202 (neutro) quando o e-mail não existe', async () => {
      vi.mocked(query).mockResolvedValueOnce([]) // findMemberByEmail (não encontrado)

      const ctx = makeContext({
        body: { email: 'naoexiste@exemplo.com' },
      })
      const res = await requestPasswordResetHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(202)
      expect(body.message).toContain('aceita')
    })

    it('retorna 400 quando o e-mail é inválido', async () => {
      const ctx = makeContext({
        body: { email: 'não-é-um-email' },
      })
      const res = await requestPasswordResetHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })
  })

  describe('POST /auth/password-reset/confirm', () => {
    it('retorna 204 quando o token é válido', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'prt1', member_id: 'm1' },
      ]) // findActivePasswordResetToken
      vi.mocked(query).mockResolvedValueOnce([]) // UPDATE members (senha)
      vi.mocked(query).mockResolvedValueOnce([]) // markPasswordResetTokenAsUsed

      const ctx = makeContext({
        body: { token: 'um-token-de-10-caracteres', password: 'senhaNova123' },
      })
      const res = await confirmPasswordResetHandler(ctx)

      expect(res.status).toBe(204)
    })

    it('retorna 400 quando o token é inválido', async () => {
      vi.mocked(query).mockResolvedValueOnce([]) // findActivePasswordResetToken

      const ctx = makeContext({
        body: { token: 'token-invalido', password: 'senhaNova123' },
      })
      const res = await confirmPasswordResetHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(400)
      expect(body.code).toBe('invalid_token')
    })

    it('retorna 400 quando a senha é muito curta', async () => {
      const ctx = makeContext({
        body: { token: 'um-token-de-10-caracteres', password: 'curta' },
      })
      const res = await confirmPasswordResetHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })
  })

  describe('POST /auth/verify-email', () => {
    it('retorna 204 quando o token é válido', async () => {
      vi.mocked(query).mockResolvedValueOnce([
        { id: 'evt1', member_id: 'm1' },
      ]) // findActiveEmailVerificationToken
      vi.mocked(query).mockResolvedValueOnce([]) // UPDATE members (email_verified_at)
      vi.mocked(query).mockResolvedValueOnce([]) // markEmailVerificationTokenAsUsed

      const ctx = makeContext({
        body: { token: 'um-token-de-10-caracteres' },
      })
      const res = await verifyEmailHandler(ctx)

      expect(res.status).toBe(204)
    })

    it('retorna 400 quando o token é inválido', async () => {
      vi.mocked(query).mockResolvedValueOnce([]) // findActiveEmailVerificationToken

      const ctx = makeContext({
        body: { token: 'token-invalido' },
      })
      const res = await verifyEmailHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(400)
      expect(body.code).toBe('invalid_token')
    })

    it('retorna 400 quando o token é muito curto', async () => {
      const ctx = makeContext({
        body: { token: 'curto' },
      })
      const res = await verifyEmailHandler(ctx)
      const body = (await res.json()) as ErrorBody

      expect(res.status).toBe(400)
      expect(body.code).toBe('validation_error')
    })
  })
})
