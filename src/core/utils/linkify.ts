/**
 * Divide um texto digitado por usuários em segmentos de texto e link.
 *
 * Segurança (regra do produto): a renderização usa componentes React — nunca
 * HTML injetado — e só se tornam link URLs com esquema `http`/`https` (ou
 * `www.` → `https`). Esquemas perigosos (`javascript:`, `data:`,
 * `vbscript:`…) permanecem como texto puro, então o clique não tem efeito.
 */

/** Um pedaço do texto original: trecho literal ou URL clicável. */
export interface LinkifySegment {
  tipo: 'texto' | 'link'
  /** Conteúdo exibido (idêntico ao texto original no trecho). */
  valor: string
  /** URL segura (`http`/`https`) quando `tipo === 'link'`. */
  href?: string
}

/** Padrão de URL: esquema explícito http/https ou começo `www.`. */
const PADRAO_URL = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi

/** Pontuação de fechamento de frase que não costuma pertencer à URL. */
const PONTUACAO_FINAL = /['".,;:!?]/

/**
 * Remove pontuação final que "colou" na URL pela frase
 * (ex.: "veja https://a.com." → link sem o ponto final).
 * Um `)` só é removido se não houver `(` correspondente (links como
 * `https://pt.wikipedia.org/wiki/Brasil_(país)` continuam inteiros).
 */
function cortarPontuacaoFinal(bruto: string): { url: string; resto: string } {
  let url = bruto
  let resto = ''
  while (url.length > 0 && PONTUACAO_FINAL.test(url.slice(-1))) {
    resto = url.slice(-1) + resto
    url = url.slice(0, -1)
  }
  if (url.endsWith(')') && !url.includes('(')) {
    resto = ')' + resto
    url = url.slice(0, -1)
  }
  return { url, resto }
}

/** Confirma que a URL é navegável (esquema http/https); caso contrário devolve null. */
function paraHref(bruto: string): string | null {
  const candidato = /^www\./i.test(bruto) ? `https://${bruto}` : bruto
  try {
    const url = new URL(candidato)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return candidato
  } catch {
    return null
  }
}

/**
 * Transforma o texto em segmentos. Os trechos que não são link (incluindo
 * URLs com esquema não permitido) voltam byte a byte, preservando quebras de
 * linha e espaços (o texto é exibido com `white-space: pre-wrap`).
 */
export function linkifyTexto(texto: string): LinkifySegment[] {
  if (texto.trim() === '') return [{ tipo: 'texto', valor: texto }]

  const segmentos: LinkifySegment[] = []
  let cursor = 0

  for (const correspondencia of texto.matchAll(PADRAO_URL)) {
    const inicio = correspondencia.index ?? 0
    const bruto = correspondencia[0]
    if (inicio > cursor) {
      segmentos.push({ tipo: 'texto', valor: texto.slice(cursor, inicio) })
    }
    cursor = inicio + bruto.length

    const { url, resto } = cortarPontuacaoFinal(bruto)
    const href = paraHref(url)
    if (!href) {
      segmentos.push({ tipo: 'texto', valor: bruto })
      continue
    }
    segmentos.push({ tipo: 'link', valor: url, href })
    if (resto !== '') {
      segmentos.push({ tipo: 'texto', valor: resto })
    }
  }

  if (cursor < texto.length) {
    segmentos.push({ tipo: 'texto', valor: texto.slice(cursor) })
  }

  return segmentos.length > 0 ? segmentos : [{ tipo: 'texto', valor: texto }]
}
