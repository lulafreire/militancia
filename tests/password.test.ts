// Verifica o módulo de senha: formato, determinismo do salt e comparação.
import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '../server/lib/password.mjs'

describe('hash de senha (password.mjs)', () => {
  it('gera o formato $scrypt$salt$hash', () => {
    const hash = hashPassword('senha-de-teste')

    expect(hash.startsWith('$scrypt$')).toBe(true)
    expect(hash.split('$')).toHaveLength(4)
  })

  it('usa salt aleatório: dois hashes da mesma senha diferem', () => {
    const a = hashPassword('senha-de-teste')
    const b = hashPassword('senha-de-teste')

    expect(a).not.toBe(b)
  })

  it('confere a senha correta', () => {
    const hash = hashPassword('senha-de-teste')

    expect(verifyPassword('senha-de-teste', hash)).toBe(true)
  })

  it('rejeita a senha errada', () => {
    const hash = hashPassword('senha-de-teste')

    expect(verifyPassword('outra-senha', hash)).toBe(false)
  })

  it('rejeita hashes fora do formato', () => {
    expect(verifyPassword('senha', '')).toBe(false)
    expect(verifyPassword('senha', 'plaintext')).toBe(false)
    expect(verifyPassword('senha', '$scrypt$sem-hash')).toBe(false)
    expect(verifyPassword('senha', '$bcrypt$a$b$c')).toBe(false)
  })
})
