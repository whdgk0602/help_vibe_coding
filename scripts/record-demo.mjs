// README에 넣을 영상과 화면을 만든다. 먼저 npm run build를 실행한다. 사용법: node scripts/record-demo.mjs
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'

const media = join(import.meta.dirname, '..', 'docs', 'media')
const temporary = mkdtempSync(join(tmpdir(), 'demo-'))
const size = { width: 1280, height: 800 }
const LEAK = '비회원이 profiles에서 회원 2명의 연락처를 읽었습니다.'
mkdirSync(media, { recursive: true })

const server = spawn(process.execPath, [join(import.meta.dirname, 'serve-out.mjs')], { stdio: 'inherit' })
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : undefined) })
try {
  const context = await browser.newContext({ viewport: size, recordVideo: { dir: temporary, size } })
  const page = await context.newPage()
  const pause = (ms) => page.waitForTimeout(ms)
  await page.goto('http://127.0.0.1:4173/', { waitUntil: 'load' })
  await pause(2000)
  await page.screenshot({ path: join(media, 'start.png') })
  await page.getByRole('radio', { name: /본인/ }).check({ force: true })
  await pause(1500)
  await page.getByRole('button', { name: '취약한 예제로 체험하기' }).click()
  const leak = page.getByRole('link', { name: LEAK })
  await leak.waitFor({ timeout: 60_000 })
  await pause(3000)
  await page.screenshot({ path: join(media, 'result.png') })
  await leak.click()
  await pause(4000)
  await page.screenshot({ path: join(media, 'detail.png') })
  const attack = page.getByRole('button', { name: '수정 적용 후 다시 공격하기' })
  await attack.scrollIntoViewIfNeeded()
  await pause(3000)
  await attack.click()
  await page.getByText('타인의 접근을 막았고').waitFor({ timeout: 60_000 })
  await pause(4000)
  await page.screenshot({ path: join(media, 'verified.png') })
  await page.mouse.wheel(0, 500)
  await pause(4000)
  await context.close()
  await page.video().saveAs(join(media, 'demo.webm'))
} finally {
  await browser.close()
  server.kill()
}
