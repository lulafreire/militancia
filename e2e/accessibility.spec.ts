import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const seriousViolations = async (page: Page) => {
  const results = await new AxeBuilder({ page }).analyze()
  return results.violations.filter(
    (violation) => violation.impact === 'critical' || violation.impact === 'serious',
  )
}

async function loginAs(page: Page, email: string, landingHeading: string) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill('demo123')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: landingHeading })).toBeVisible({
    timeout: 15_000,
  })
}

test('tela de login não possui violações graves de acessibilidade', async ({ page }) => {
  await page.goto('/login')

  expect(await seriousViolations(page)).toEqual([])
})

test('feed autenticado não possui violações graves de acessibilidade', async ({ page }) => {
  await loginAs(page, 'ana.souza@militancia.org', 'Feed')

  expect(await seriousViolations(page)).toEqual([])
})

test('diretório autenticado não possui violações graves de acessibilidade', async ({ page }) => {
  await loginAs(page, 'ana.souza@militancia.org', 'Feed')
  await page.getByRole('link', { name: 'Diretório' }).first().click()
  await expect(page.getByRole('heading', { name: 'Diretório de militantes' })).toBeVisible({
    timeout: 15_000,
  })

  expect(await seriousViolations(page)).toEqual([])
})

test('lista de eventos não possui violações graves de acessibilidade', async ({ page }) => {
  await loginAs(page, 'ana.souza@militancia.org', 'Feed')
  await page.getByRole('link', { name: 'Eventos' }).first().click()
  await expect(page.getByRole('heading', { name: 'Eventos' })).toBeVisible()

  expect(await seriousViolations(page)).toEqual([])
})

test('detalhe de evento não possui violações graves de acessibilidade', async ({ page }) => {
  await loginAs(page, 'ana.souza@militancia.org', 'Feed')
  await page.goto('/eventos/e1')
  await expect(
    page.getByRole('heading', { name: 'Plenária Estadual de Formação Política' }),
  ).toBeVisible({ timeout: 15_000 })

  expect(await seriousViolations(page)).toEqual([])
})

test('onboarding não possui violações graves de acessibilidade', async ({ page }) => {
  await loginAs(page, 'diego.ferreira@militancia.org', 'Complete seu perfil')

  expect(await seriousViolations(page)).toEqual([])
})

test('painel admin não possui violações graves de acessibilidade', async ({ page }) => {
  await loginAs(page, 'elisa.rocha@militancia.org', 'Feed')
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'Painel administrativo' })).toBeVisible({
    timeout: 15_000,
  })

  expect(await seriousViolations(page)).toEqual([])
})

test('mapa não possui violações graves de acessibilidade', async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+XyKjWQAAAABJRU5ErkJggg==',
        'base64',
      ),
    })
  })

  await loginAs(page, 'ana.souza@militancia.org', 'Feed')
  await page.goto('/mapa')
  await expect(page.getByRole('heading', { name: 'Mapa da militância' })).toBeVisible({
    timeout: 15_000,
  })
  await expect(page.locator('[data-testid="map-marker"]').first()).toBeVisible({
    timeout: 30_000,
  })

  expect(await seriousViolations(page)).toEqual([])
})

test('página offline não possui violações graves de acessibilidade', async ({ page }) => {
  await loginAs(page, 'ana.souza@militancia.org', 'Feed')
  await page.goto('/offline')
  await expect(page.getByRole('heading', { name: 'Conexão restabelecida' })).toBeVisible({
    timeout: 15_000,
  })

  expect(await seriousViolations(page)).toEqual([])
})

test('menu móvel permite navegar e fecha após a escolha', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await loginAs(page, 'ana.souza@militancia.org', 'Feed')

  const menuButton = page.getByRole('button', { name: 'Abrir menu de navegação' })
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
  await menuButton.click()

  const drawer = page.locator('#main-navigation-drawer')
  await expect(drawer.getByRole('link', { name: 'Eventos' })).toBeVisible()
  await drawer.getByRole('link', { name: 'Eventos' }).click()

  await expect(page.getByRole('heading', { name: 'Eventos' })).toBeVisible()
  await expect(menuButton).toHaveAttribute('aria-expanded', 'false')
})
