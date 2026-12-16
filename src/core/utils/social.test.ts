import { describe, expect, it } from 'vitest'

import { extrairHandle, montarUrlSocial } from './social'

describe('extrairHandle', () => {
  it('extrai o handle de URLs completas das redes', () => {
    expect(extrairHandle('https://instagram.com/luiza.araujo', 'instagram')).toBe('luiza.araujo')
    expect(extrairHandle('https://www.facebook.com/luiza.araujo', 'facebook')).toBe('luiza.araujo')
    expect(extrairHandle('https://x.com/luiza_araujo', 'x')).toBe('luiza_araujo')
    expect(extrairHandle('https://www.linkedin.com/in/luiza-araujo/', 'linkedin')).toBe(
      'luiza-araujo',
    )
  })

  it('aceita o formato legado twitter.com para o X', () => {
    expect(extrairHandle('https://twitter.com/luiza_araujo', 'x')).toBe('luiza_araujo')
  })

  it('devolve vazio para URL nula, inválida ou de outra rede', () => {
    expect(extrairHandle(null, 'instagram')).toBe('')
    expect(extrairHandle(undefined, 'x')).toBe('')
    expect(extrairHandle('https://google.com/luiza', 'instagram')).toBe('')
    expect(extrairHandle('não é URL', 'facebook')).toBe('')
  })
})

describe('montarUrlSocial', () => {
  it('monta a URL completa a partir da conta', () => {
    expect(montarUrlSocial('instagram', 'luiza.araujo')).toBe('https://instagram.com/luiza.araujo')
    expect(montarUrlSocial('linkedin', 'luiza-araujo')).toBe('https://linkedin.com/in/luiza-araujo')
    expect(montarUrlSocial('x', 'luiza_araujo')).toBe('https://x.com/luiza_araujo')
  })

  it('descarta o @ inicial quando o usuário digita com @', () => {
    expect(montarUrlSocial('instagram', '@luiza.araujo')).toBe('https://instagram.com/luiza.araujo')
  })

  it('devolve vazio quando a conta fica vazia', () => {
    expect(montarUrlSocial('facebook', '')).toBe('')
    expect(montarUrlSocial('facebook', '   ')).toBe('')
    expect(montarUrlSocial('facebook', '@')).toBe('')
  })
})
