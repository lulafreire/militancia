import { describe, expect, it } from 'vitest'
import { linkifyTexto } from './linkify'

describe('linkifyTexto', () => {
  it('texto sem URL vira um único segmento de texto', () => {
    expect(linkifyTexto('Olá, militantes!')).toEqual([
      { tipo: 'texto', valor: 'Olá, militantes!' },
    ])
  })

  it('texto vazio ou só espaços vira texto', () => {
    expect(linkifyTexto('')).toEqual([{ tipo: 'texto', valor: '' }])
    expect(linkifyTexto('   \n  ')).toEqual([{ tipo: 'texto', valor: '   \n  ' }])
  })

  it('URL com https vira link', () => {
    const segmentos = linkifyTexto('Acesse https://militancia.org/panfleto hoje')
    expect(segmentos).toEqual([
      { tipo: 'texto', valor: 'Acesse ' },
      { tipo: 'link', valor: 'https://militancia.org/panfleto', href: 'https://militancia.org/panfleto' },
      { tipo: 'texto', valor: ' hoje' },
    ])
  })

  it('URL com http também vira link', () => {
    const segmentos = linkifyTexto('http://exemplo.com')
    expect(segmentos).toEqual([
      { tipo: 'link', valor: 'http://exemplo.com', href: 'http://exemplo.com' },
    ])
  })

  it('URL começando com www vira link com https', () => {
    const segmentos = linkifyTexto('Veja www.acampamento.org.br!')
    expect(segmentos).toEqual([
      { tipo: 'texto', valor: 'Veja ' },
      { tipo: 'link', valor: 'www.acampamento.org.br', href: 'https://www.acampamento.org.br' },
      { tipo: 'texto', valor: '!' },
    ])
  })

  it('não inclui pontuação final de frase no link', () => {
    const segmentos = linkifyTexto('Confira https://exemplo.com/a, e comente.')
    expect(segmentos[1]).toEqual({
      tipo: 'link',
      valor: 'https://exemplo.com/a',
      href: 'https://exemplo.com/a',
    })
    expect(segmentos[2]).toEqual({ tipo: 'texto', valor: ',' })
  })

  it('mantém parêntese dentro da URL quando há abertura correspondente', () => {
    const segmentos = linkifyTexto('https://pt.wikipedia.org/wiki/Brasil_(país)')
    expect(segmentos[0]).toEqual({
      tipo: 'link',
      valor: 'https://pt.wikipedia.org/wiki/Brasil_(país)',
      href: 'https://pt.wikipedia.org/wiki/Brasil_(país)',
    })
  })

  it('remove parêntese final desbalanceado do link', () => {
    const segmentos = linkifyTexto('(leia https://exemplo.com/relatorio)')
    expect(segmentos).toEqual([
      { tipo: 'texto', valor: '(leia ' },
      { tipo: 'link', valor: 'https://exemplo.com/relatorio', href: 'https://exemplo.com/relatorio' },
      { tipo: 'texto', valor: ')' },
    ])
  })

  it('transforma várias URLs em um mesmo texto', () => {
    const segmentos = linkifyTexto(
      'https://a.org e www.b.org e de novo https://c.org/caminho',
    )
    const links = segmentos.filter((segmento) => segmento.tipo === 'link')
    expect(links).toHaveLength(3)
    expect(links[0]?.href).toBe('https://a.org')
    expect(links[1]?.href).toBe('https://www.b.org')
    expect(links[2]?.href).toBe('https://c.org/caminho')
  })

  it('esquemas perigosos permanecem como texto puro (nunca viram link)', () => {
    for (const malicioso of [
      'javascript:alert(1)',
      'JAVASCRIPT://x',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox',
      'mailto:contato@exemplo.com',
    ]) {
      const segmentos = linkifyTexto(malicioso)
      expect(segmentos, malicioso).toEqual([{ tipo: 'texto', valor: malicioso }])
    }
  })

  it('esquema https colado em texto com pontuação dupla', () => {
    const segmentos = linkifyTexto('link: https://exemplo.com/x).')
    expect(segmentos[1]).toEqual({
      tipo: 'link',
      valor: 'https://exemplo.com/x',
      href: 'https://exemplo.com/x',
    })
  })

  it('preserva quebras de linha e espaços entre segmentos', () => {
    const segmentos = linkifyTexto('linha um\nhttps://a.org\nlinha três')
    expect(segmentos).toEqual([
      { tipo: 'texto', valor: 'linha um\n' },
      { tipo: 'link', valor: 'https://a.org', href: 'https://a.org' },
      { tipo: 'texto', valor: '\nlinha três' },
    ])
  })

  it('URL inválida após o corte vira texto (defesa em profundidade)', () => {
    // `http://` sozinho casa no padrão, mas `new URL` falha → texto puro.
    expect(linkifyTexto('http://')).toEqual([{ tipo: 'texto', valor: 'http://' }])
  })
})
