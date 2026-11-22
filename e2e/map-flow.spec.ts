import { expect, test } from '@playwright/test'

// Fluxo solicitado: login → mapa (marcadores reais via supercluster) → RSVP em evento.
test('login, mapa com marcadores e confirmação de presença', async ({ page }) => {
  await page.goto('/login')

  await page.getByLabel('E-mail').fill('ana.souza@militancia.org')
  await page.getByLabel('Senha').fill('demo123')
  await page.getByRole('button', { name: 'Entrar' }).click()

  await expect(page.getByRole('heading', { name: 'Feed' })).toBeVisible()

  await page.getByRole('link', { name: 'Mapa' }).first().click()
  await expect(
    page.getByRole('heading', { name: 'Mapa da militância' }),
  ).toBeVisible()

  const markers = page.locator('[data-testid="map-marker"]')
  await expect(markers.first()).toBeVisible({ timeout: 30_000 })
  expect(await markers.count()).toBeGreaterThanOrEqual(3)

  await page.getByRole('link', { name: 'Eventos' }).first().click()
  await expect(page.getByRole('heading', { name: 'Eventos' })).toBeVisible()

  await page.getByRole('button', { name: 'Ver mais' }).first().click()
  await expect(
    page.getByRole('button', { name: 'Confirmar presença' }),
  ).toBeVisible()

  await page.getByRole('button', { name: 'Confirmar presença' }).click()
  await expect(page.getByText('Presença confirmada').first()).toBeVisible()
})

test('link público de RSVP funciona sem login', async ({ page }) => {
  await page.goto('/eventos/pub-e1-spform2026/publico')

  await expect(
    page.getByRole('heading', { name: 'Plenária Estadual de Formação Política' }),
  ).toBeVisible()

  await page.getByLabel('Nome').fill('Visitante Teste')
  await page.getByLabel('E-mail').fill('visitante@example.org')
  await page.getByRole('button', { name: 'Confirmar presença' }).click()

  await expect(page.getByText('Presença confirmada').first()).toBeVisible()
})
