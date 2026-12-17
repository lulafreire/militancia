import { expect, test, type Page } from '@playwright/test'

// C7 — E2E do **ciclo offline → volta → sincronização** contra a API real
// (useMocks=false, mesma suíte da C5). O `context.setOffline(true)` desliga a
// rede na borda do navegador: `navigator.onLine` vira `false` e as mutações
// (publicação, comentário) são enfileiradas localmente. Ao voltar a rede, o
// evento `online` dispara o flush da fila e o feed recarrega o estado real.
//
// Sem `DATABASE_URL` (branch de TESTE), a suíte inteira pula.

test.skip(!process.env.DATABASE_URL, 'E2E da API real exige DATABASE_URL de TESTE (branch do Neon).')

const stamp = Date.now()
const EMAIL = `c7-e2e-${stamp}@example.org`
const SENHA = `Senha-C7-${stamp}!`

test.beforeAll(async ({ request }) => {
  const res = await request.post('/api/auth/register', {
    data: { name: 'Militante da C7', email: EMAIL, password: SENHA, consent: true },
  })
  expect([201, 409]).toContain(res.status())

  if (res.status() === 201) {
    const session = (await res.json()) as { token: string }
    const perfil = await request.put('/api/members/me', {
      headers: { Authorization: `Bearer ${session.token}` },
      data: {
        name: 'Militante da C7',
        bio: 'Usuário de E2E do ciclo offline (C7).',
        city: 'São Paulo',
        state: 'SP',
        lat: -23.55,
        lng: -46.63,
        mapPrecision: 'approx',
      },
    })
    expect(perfil.status()).toBe(200)
  }
})

/** Login real contra a API de teste; termina no Feed carregado. */
async function login(page: Page): Promise<void> {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(EMAIL)
  await page.getByLabel('Senha').fill(SENHA)
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page.getByRole('heading', { name: 'Feed' })).toBeVisible()
}

test('C7 — publicação e comentário offline sincronizam ao voltar a rede', async ({ page }) => {
  await login(page)

  // 1. Online: publica a referência que receberá o comentário offline.
  await page.getByLabel('Compartilhe uma atualização com a militância.').fill('Post de referência C7')
  await page.getByRole('button', { name: 'Publicar' }).click()
  await expect(page.getByText('Post de referência C7')).toBeVisible()

  // 2. Offline: a publicação nova é enfileirada (sem erro, formulário limpo).
  await page.context().setOffline(true)
  await page.getByLabel('Compartilhe uma atualização com a militância.').fill('Post offline C7')
  await page.getByRole('button', { name: 'Publicar' }).click()

  // O formulário limpa (a ação foi aceita pela fila) e o contador de pendências aparece.
  await expect(page.getByLabel('Compartilhe uma atualização com a militância.')).toHaveValue('')
  await expect(page.getByText(/aguardando conexão/)).toBeVisible()
  // Nenhuma publicação nova apareceu no feed ainda (o refetch falharia offline).
  await expect(page.getByText('Post offline C7')).toHaveCount(0)

  // 3. Offline: comentário na publicação de referência — entra como otimista.
  await page.getByRole('button', { name: /^Comentários/ }).first().click()
  await page.getByLabel('Escreva um comentário.').fill('Comentário offline C7')
  await page.getByLabel('Escreva um comentário.').press('Enter')
  await expect(page.getByText('Comentário offline C7')).toBeVisible()

  // 4. Volta a rede: o flush envia a fila e o feed sincroniza.
  await page.context().setOffline(false)
  await expect(page.getByText('Post offline C7')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByText('Comentário offline C7')).toBeVisible()
  // A fila ficou vazia (o contador sumiu).
  await expect(page.getByText(/aguardando conexão/)).toHaveCount(0)
})
