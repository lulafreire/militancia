import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import '@/core/i18n'
import { ensureLanguageResources, getStoredLanguage } from '@/core/i18n'
import App from './App'
import { initErrorReporting } from '@/core/services/errorReporter'
import { startWebVitals } from '@/core/services/webVitals'

// Service Worker: a atualização é controlada pelo usuário (ver UpdatePrompt).
registerSW({ immediate: true })

// Observabilidade de produção (Sentry) e Web Vitals.
void initErrorReporting()
startWebVitals()

async function bootstrap(): Promise<void> {
  // Carrega o pacote de tradução do idioma salvo antes de renderizar, para não
  // piscar textos no idioma errado.
  await ensureLanguageResources(getStoredLanguage())

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void bootstrap()
