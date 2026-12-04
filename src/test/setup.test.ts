import { describe, expect, it } from 'vitest'

/**
 * Contrato do ambiente de teste.
 *
 * O `persist` do zustand (stores de autenticação, UI e fila offline) grava a
 * sessão em `localStorage`; sem um storage funcional, qualquer ação que passe
 * pelo store quebra com `Cannot read properties of undefined (reading
 * 'setItem')`. Este teste trava o contrato: o ambiente de teste **precisa**
 * entregar um `Storage` utilizável, independentemente da versão do Node.
 */
describe('ambiente de teste', () => {
  it('expõe um localStorage funcional', () => {
    expect(typeof localStorage).toBe('object')
    localStorage.setItem('militancia.teste', 'ok')
    expect(localStorage.getItem('militancia.teste')).toBe('ok')
    localStorage.removeItem('militancia.teste')
    expect(localStorage.getItem('militancia.teste')).toBeNull()
  })

  it('expõe um sessionStorage funcional', () => {
    expect(typeof sessionStorage).toBe('object')
    sessionStorage.setItem('militancia.teste', 'ok')
    expect(sessionStorage.getItem('militancia.teste')).toBe('ok')
    sessionStorage.clear()
  })
})
