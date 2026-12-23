import { defineConfig } from '@playwright/test'

const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : undefined)

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  use: { baseURL: 'http://127.0.0.1:4173', channel },
  webServer: { command: 'node scripts/serve-out.mjs', url: 'http://127.0.0.1:4173', reuseExistingServer: false },
})
