// F1 — utilitários de redes sociais: extrai o handle de uma URL e monta a URL
// completa a partir do handle. Usados no onboarding/perfil.

export type RedeSocial = 'instagram' | 'facebook' | 'x' | 'linkedin'

interface RedeConfig {
  dominio: string
  /** Domínio legado também aceito na extração (ex.: twitter.com para o X). */
  dominioLegado?: string
  prefixo: string
}

const REDES: Record<RedeSocial, RedeConfig> = {
  instagram: { dominio: 'instagram.com', prefixo: 'instagram.com/' },
  facebook: { dominio: 'facebook.com', prefixo: 'facebook.com/' },
  x: { dominio: 'x.com', dominioLegado: 'twitter.com', prefixo: 'x.com/' },
  linkedin: { dominio: 'linkedin.com', prefixo: 'linkedin.com/in/' },
}

/** Extrai o handle (conta) de uma URL da rede; '' quando a URL é inválida/vazia. */
export function extrairHandle(url: string | null | undefined, rede: RedeSocial): string {
  if (!url) return ''
  try {
    const parsed = new URL(url)
    const config = REDES[rede]
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
    const dominioValido =
      host === config.dominio ||
      host === config.dominioLegado ||
      host.endsWith(`.${config.dominio}`)
    if (!dominioValido) return ''
    const caminho = decodeURIComponent(parsed.pathname).replace(/^\/+|\/+$/g, '')
    if (rede === 'linkedin') return caminho.replace(/^in\//, '')
    return caminho.split('/')[0] ?? ''
  } catch {
    return ''
  }
}

/** Monta a URL completa da rede a partir do handle (sem @). '' quando vazio. */
export function montarUrlSocial(rede: RedeSocial, handle: string): string {
  const conta = handle.trim().replace(/^@/, '')
  if (!conta) return ''
  const config = REDES[rede]
  return `https://${config.prefixo}${conta}`
}
