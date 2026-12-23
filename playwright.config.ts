import { defineConfig } from '@playwright/test'

const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : undefined)

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  // 브라우저마다 DB를 띄우므로 동시에 돌리면 서로 느려진다.
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:4173', channel },
  webServer: { command: 'node scripts/serve-out.mjs', url: 'http://127.0.0.1:4173', reuseExistingServer: false },
})
