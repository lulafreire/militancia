import { defineConfig, devices } from '@playwright/test'

// C5 — E2E do front contra a **API real** (useMocks=false), com injeção de falhas.
//
// O dev server sobe front + API no mesmo domínio (ADR 0004 — `apiDevPlugin`) contra
// uma branch de TESTE do Neon. Nunca aponte `DATABASE_URL` para produção:
//
//   $env:DATABASE_URL='postgresql://…branch de teste…'; npm run test:e2e:api
//
// Os specs pulam sozinhos quando `DATABASE_URL` não está definida (o CI roda sem).

const channel = process.env.PLAYWRIGHT_CHANNEL

export default defineConfig({
  testDir: './e2e-api',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5174',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run dev -- --port 5174 --strictPort --mode integration',
    url: 'http://localhost:5174',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      VITE_USE_MOCKS: 'false',
      // Same-origin: o front fala com a API do próprio dev server (como em produção).
      VITE_API_BASE_URL: 'http://localhost:5174/api',
      DATABASE_URL: process.env.DATABASE_URL ?? '',
      SESSION_SECRET: process.env.SESSION_SECRET ?? 'segredo-de-e2e-contra-api-real-32-chars!!',
      LOG_LEVEL: 'warn',
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) },
    },
  ],
})
