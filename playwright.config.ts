import { defineConfig, devices } from '@playwright/test'

// Permite usar o Chrome/Edge já instalado no Windows sem baixar o Chromium:
//   $env:PLAYWRIGHT_CHANNEL='chrome'; npm run test:e2e
// No CI, deixe a variável vazia para usar o Chromium do Playwright.
const channel = process.env.PLAYWRIGHT_CHANNEL

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  // O mapa executa WebGL e recebe bastante CPU; um worker evita falsos timeouts
  // quando a auditoria axe roda em paralelo.
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run dev -- --port 5173 --strictPort',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { VITE_USE_MOCKS: 'true' },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) },
    },
  ],
})
