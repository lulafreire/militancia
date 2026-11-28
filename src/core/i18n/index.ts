import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { ptBR } from '@/core/i18n/resources/pt-BR'

/**
 * Textos do app.
 *
 * - `pt-BR` é o idioma padrão do produto e entra no bundle inicial.
 * - `en` é a tradução de referência, carregada sob demanda (chunk separado)
 *   quando o usuário escolhe esse idioma.
 *
 * O idioma escolhido é persistido em `militancia.locale` e aplicado assim que
 * o bundle carrega, evitando "flash" de texto no idioma errado.
 */

export const SUPPORTED_LANGUAGES = [
  { code: 'pt-BR', label: 'Português (Brasil)' },
  { code: 'en', label: 'English' },
] as const

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number]['code']

export const DEFAULT_LANGUAGE: SupportedLanguage = 'pt-BR'
export const LANGUAGE_STORAGE_KEY = 'militancia.locale'

const resources = {
  'pt-BR': { translation: ptBR },
}

/** Idioma salvo no navegador (ou o padrão). */
export function getStoredLanguage(): SupportedLanguage {
  if (typeof localStorage === 'undefined') return DEFAULT_LANGUAGE
  const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY)
  return SUPPORTED_LANGUAGES.some((language) => language.code === stored)
    ? (stored as SupportedLanguage)
    : DEFAULT_LANGUAGE
}

/**
 * Garante que o pacote de tradução do idioma esteja carregado.
 * O inglês é buscado sob demanda; o português já vem no bundle inicial.
 */
export async function ensureLanguageResources(language: SupportedLanguage): Promise<void> {
  if (i18n.hasResourceBundle(language, 'translation')) return
  if (language !== 'en') return

  const { en } = await import('@/core/i18n/resources/en')
  i18n.addResourceBundle('en', 'translation', en, true, true)
}

/** Salva e aplica o idioma escolhido. */
export async function setLanguage(language: SupportedLanguage): Promise<void> {
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language)
  }
  await ensureLanguageResources(language)
  await i18n.changeLanguage(language)
  if (typeof document !== 'undefined') {
    document.documentElement.lang = language
  }
}

void i18n.use(initReactI18next).init({
  resources,
  lng: getStoredLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  interpolation: { escapeValue: false },
})

if (typeof document !== 'undefined') {
  document.documentElement.lang = i18n.language
}

export default i18n
