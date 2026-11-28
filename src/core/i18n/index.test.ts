import { beforeEach, describe, expect, it } from 'vitest'
import i18n, {
  DEFAULT_LANGUAGE,
  ensureLanguageResources,
  getStoredLanguage,
  LANGUAGE_STORAGE_KEY,
  setLanguage,
  SUPPORTED_LANGUAGES,
} from './index'

describe('i18n', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('expõe os idiomas suportados', () => {
    expect(SUPPORTED_LANGUAGES.map((language) => language.code)).toEqual(['pt-BR', 'en'])
    expect(DEFAULT_LANGUAGE).toBe('pt-BR')
  })

  it('usa o idioma padrão quando não há escolha salva', () => {
    expect(getStoredLanguage()).toBe(DEFAULT_LANGUAGE)
  })

  it('lê o idioma salvo no navegador', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en')

    expect(getStoredLanguage()).toBe('en')
  })

  it('ignora idiomas desconhecidos', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'fr')

    expect(getStoredLanguage()).toBe(DEFAULT_LANGUAGE)
  })

  it('carrega o pacote de inglês sob demanda', async () => {
    await ensureLanguageResources('en')

    expect(i18n.hasResourceBundle('en', 'translation')).toBe(true)
  })

  it('não recarrega o pacote já presente', async () => {
    await ensureLanguageResources('en')
    await ensureLanguageResources('en')

    expect(i18n.hasResourceBundle('en', 'translation')).toBe(true)
  })

  it('troca o idioma e persiste a escolha', async () => {
    await setLanguage('en')

    expect(i18n.language).toBe('en')
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en')
    expect(document.documentElement.lang).toBe('en')

    await setLanguage('pt-BR')
    expect(i18n.language).toBe('pt-BR')
    expect(document.documentElement.lang).toBe('pt-BR')
  })
})
