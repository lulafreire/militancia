// Verificação da CSP em runtime: abre o build de produção com os cabeçalhos
// aplicados (npm run preview) e falha se houver violação de CSP.
//
// Uso:
//   npm run build && npm run preview -- --port 4173
//   node scripts/verify-csp.mjs
import { chromium } from '@playwright/test'

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4173'
const issues = []

const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage()

page.on('console', (message) => {
  const text = message.text()
  if (message.type() === 'error' || text.includes('Content Security Policy')) {
    issues.push(`[console.${message.type()}] ${text}`)
  }
})
page.on('pageerror', (error) => issues.push(`[pageerror] ${error.message}`))
page.on('requestfailed', (request) =>
  issues.push(`[requestfailed] ${request.url()} ${request.failure()?.errorText ?? ''}`),
)

async function step(name, action) {
  try {
    await action()
    console.log(`ok  ${name}`)
  } catch (error) {
    issues.push(`[${name}] ${error.message}`)
    console.log(`ERRO ${name}: ${error.message}`)
  }
}

await step('login', async () => {
  await page.goto(`${BASE_URL}/login`)
  await page.getByLabel('E-mail').fill('ana.souza@militancia.org')
  await page.getByLabel('Senha').fill('demo123')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await page.getByRole('heading', { name: 'Feed' }).waitFor({ timeout: 15_000 })
})

await step('mapa (estilo + tiles + marcadores)', async () => {
  await page.getByRole('link', { name: 'Mapa' }).first().click()
  await page.locator('[data-testid="map-marker"]').first().waitFor({ timeout: 30_000 })
  // Dá tempo de tiles/estilo/glyphs carregarem e violações aparecerem no console.
  await page.waitForTimeout(4_000)
})

await step('detalhe de evento (RSVP + check-in)', async () => {
  await page.getByRole('link', { name: 'Eventos' }).first().click()
  await page.getByRole('link', { name: 'Ver mais' }).first().click()
  await page.getByRole('button', { name: 'Confirmar presença' }).waitFor({ timeout: 10_000 })
})

await step('RSVP público e política de privacidade', async () => {
  await page.goto(`${BASE_URL}/eventos/pub-e1-spform2026/publico`)
  await page
    .getByRole('heading', { name: 'Plenária Estadual de Formação Política' })
    .waitFor({ timeout: 10_000 })
  await page.goto(`${BASE_URL}/privacidade`)
  await page.getByRole('heading', { name: 'Política de privacidade' }).waitFor({ timeout: 10_000 })
})

await step('service worker (PWA)', async () => {
  const ready = await page.evaluate(() =>
    navigator.serviceWorker.ready.then(() => true).catch(() => false),
  )
  if (!ready) throw new Error('service worker não ativou')
})

const cspIssues = issues.filter(
  (issue) =>
    issue.includes('Content Security Policy') ||
    issue.includes('Refused to') ||
    issue.includes('violat'),
)

console.log('\n=== Relatório ===')
console.log(`Mensagens de erro coletadas: ${issues.length}`)
console.log(`Violações de CSP: ${cspIssues.length}`)
for (const issue of issues) console.log(` - ${issue}`)

await browser.close()
process.exit(cspIssues.length > 0 ? 1 : 0)
