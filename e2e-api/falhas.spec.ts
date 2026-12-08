import { expect, test, type Page } from '@playwright/test'

// C5 — E2E com **injeção de falhas** contra a API real (useMocks=false).
//
// As falhas são injetadas na borda do navegador (`page.route`): 5xx, 401, 429 e
// conexão abortada. O que se valida é o comportamento do FRONT diante de falhas
// reais do backend — estados de erro, mensagem do servidor, refresh de sessão e
// recuperação por retry — contra o handler de verdade (mesmo contrato, mesmo
// banco de teste). Sem `DATABASE_URL` (branch de TESTE), a suíte inteira pula.

test.skip(!process.env.DATABASE_URL, 'E2E da API real exige DATABASE_URL de TESTE (branch do Neon).')

// O seed de produção não define senha para as contas de demonstração (opt-in
// `SEED_PASSWORD`), então o E2E cria o próprio usuário pela API antes dos fluxos.
const stamp = Date.now()
const EMAIL = `c5-e2e-${stamp}@example.org`
const SENHA = `Senha-C5-${stamp}!`
const MENSAGEM_DE_ERRO = 'Algo deu errado. Tente novamente.'

/** Padrão de rota que casa POST e GET de `/api/posts` (com ou sem query). */
const ROTAS_POSTS = /\/api\/posts(\?|$)/

test.beforeAll(async ({ request }) => {
  const res = await request.post('/api/auth/register', {
    data: { name: 'Militante da C5', email: EMAIL, password: SENHA, consent: true },
  })
  // 201 na primeira execução; em re-execuções o e-mail já existe — o login
  // com a mesma senha continua válido (e o onboarding já foi concluído).
  expect([201, 409]).toContain(res.status())

  if (res.status() === 201) {
    // Sem onboarding o app abre "Complete seu perfil" em vez do Feed: completa
    // pela própria API antes dos fluxos de browser.
    const session = (await res.json()) as { token: string }
    const perfil = await request.put('/api/members/me', {
      headers: { Authorization: `Bearer ${session.token}` },
      data: {
        name: 'Militante da C5',
        bio: 'Usuário de E2E com injeção de falhas (C5).',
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

test('API 500 no feed: estado de erro e retry recuperam (C5)', async ({ page }) => {
  await page.route(ROTAS_POSTS, (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'falha injetada', code: 'internal_error' }),
    }),
  )

  await login(page)

  // O feed degrada para o estado de erro com ação de retry.
  await expect(page.getByText(MENSAGEM_DE_ERRO)).toBeVisible()
  expect(page.getByRole('button', { name: 'Tentar novamente' })).toBeVisible()

  // Falha removida: o retry busca de novo e o feed carrega (composer visível).
  await page.unroute(ROTAS_POSTS)
  await page.getByRole('button', { name: 'Tentar novamente' }).click()
  await expect(page.getByText(MENSAGEM_DE_ERRO)).toBeHidden()
  await expect(page.getByLabel(/Compartilhe uma atualização/)).toBeVisible()
})

test('conexão abortada: o feed degrada para o estado de erro (C5)', async ({ page }) => {
  await page.route(ROTAS_POSTS, (route) => route.abort('connectionrefused'))

  await login(page)

  await expect(page.getByText(MENSAGEM_DE_ERRO)).toBeVisible()
})

test('401 persistente (inclusive no refresh): o front encerra a sessão e volta ao login (C5)', async ({ page }) => {
  await login(page)

  // Toda leitura do feed e o próprio refresh devolvem 401 — sem recuperação
  // possível, o caminho é determinístico: endSession e volta ao login.
  await page.route(/\/api\/(posts|auth\/refresh)(\?|$)/, (route) =>
    route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'token inválido', code: 'invalid_token' }),
    }),
  )

  await page.reload()

  // Sem recuperação possível (refresh também 401): o app encerra a sessão
  // (endSession) e o guard de rota devolve ao login com o aviso de sessão
  // expirada — o estado final determinístico do fluxo.
  await page.waitForURL(/\/login/, { timeout: 15_000 })
  await expect(page.getByText('Sua sessão expirou por segurança. Entre novamente.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
})

test('429 na publicação: a mensagem genérica de erro aparece e nada é publicado (C5)', async ({ page }) => {
  await login(page)
  const composer = page.getByLabel(/Compartilhe uma atualização/)
  await expect(composer).toBeVisible()

  await page.route(ROTAS_POSTS, (route) =>
    route.fulfill({
      status: 429,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Muitas ações em sequência.', code: 'rate_limited' }),
    }),
  )

  await composer.fill('Publicação bloqueada por 429 (C5)')
  await page.getByRole('button', { name: 'Publicar' }).click()

  // O composer exibe o aviso em dois pontos (texto + região de imagem).
  await expect(page.getByText(MENSAGEM_DE_ERRO).first()).toBeVisible()
  // O rascunho permanece (nada foi publicado).
  await expect(composer).toHaveValue('Publicação bloqueada por 429 (C5)')
})

test('5xx na publicação: erro exibido e o retry publica sem duplicar (C5)', async ({ page }) => {
  await login(page)
  const composer = page.getByLabel(/Compartilhe uma atualização/)
  await expect(composer).toBeVisible()

  await page.route(ROTAS_POSTS, (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'bad gateway', code: 'internal_error' }),
      })
    }
    return route.continue()
  })

  // Texto único por execução: a branch de teste acumula posts de E2E anteriores.
  const conteudo = `Publicação da C5 com 5xx injetado ${stamp}`
  await composer.fill(conteudo)
  await page.getByRole('button', { name: 'Publicar' }).click()
  await expect(page.getByText(MENSAGEM_DE_ERRO).first()).toBeVisible()

  // Falha removida: o retry publica e a publicação aparece exatamente uma vez
  // (o parágrafo do post — o rascunho no composer não conta).
  await page.unroute(ROTAS_POSTS)
  await page.getByRole('button', { name: 'Publicar' }).click()
  const publicada = page.getByRole('paragraph').filter({ hasText: conteudo })
  await expect(publicada).toBeVisible()
  expect(await publicada.count()).toBe(1)
})
