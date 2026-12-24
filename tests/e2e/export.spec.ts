import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { SECRET } from '../helpers/code'
import { openLeak } from './helpers'
import { upload, VULNERABLE, zip } from './upload-helpers'

const save = async (page: Page) => {
  const waiting = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Markdown으로 저장' }).click()
  const download = await waiting
  return { name: download.suggestedFilename(), text: readFileSync(await download.path(), 'utf8') }
}
const total = async (page: Page, label: string) => page.getByTestId('counts').locator('div', { hasText: label }).locator('dd').textContent()

test('올린 프로젝트의 결과를 비밀 키 없이 저장하고, 외부로 보내지 않는다', async ({ page, baseURL }) => {
  const origins = new Set<string>()
  page.on('request', (request) => { if (!request.url().startsWith('blob:')) origins.add(new URL(request.url()).origin) })
  await page.goto('/')
  await upload(page, VULNERABLE)
  await expect(page.getByRole('heading', { level: 1, name: 'my-shop 점검 결과' })).toBeVisible({ timeout: 40_000 })
  const { name, text } = await save(page)
  expect(name).toMatch(/^뚫어봄-my-shop-\d{4}-\d\d-\d\d\.md$/)
  for (const label of ['재현됨', '확인됨', '확인 필요', '통과']) expect(text).toContain(`| ${label} | ${await total(page, label)} |`)
  expect(text).toContain('`my-shop-main/lib/admin.ts` 1번째 줄')
  expect(text).not.toContain(SECRET)
  expect([...origins]).toEqual([baseURL])
})

test('재검증한 SQL만 막힌 것을 확인했다고 적는다', async ({ page }) => {
  const DONE = '타인의 접근이 막히고 본인은 그대로 쓸 수 있는 것을 확인했습니다.'
  await openLeak(page)
  await page.getByRole('button', { name: '수정 적용 후 다시 공격하기' }).click()
  await expect(page.getByRole('status')).toContainText('타인의 접근을 막았고', { timeout: 40_000 })
  await page.getByRole('button', { name: '결과로 돌아가기' }).click()
  expect((await save(page)).text).toContain(DONE)
  await page.goForward()
  await page.getByRole('textbox', { name: '수정 SQL' }).fill('select 1;')
  await page.getByRole('button', { name: '결과로 돌아가기' }).click()
  const { text } = await save(page)
  expect(text).toContain('select 1;')
  expect(text).not.toContain(DONE)
})

test('비슷한 확인 필요 항목을 묶고, 상세에서 돌아와도 펼쳐 둔다', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  await upload(page, zip({
    'package.json': JSON.stringify({ name: 'many', dependencies: { next: '16.0.0' } }),
    ...Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`app/api/some-quite-long-segment-name/item-${i}/route.ts`, `export async function POST() { await db.from('a').insert({}) }`])),
  }))
  const summary = page.locator('summary', { hasText: '로그인 확인을 살펴봐야 할 서버 코드 5개' })
  await expect(summary).toBeVisible({ timeout: 40_000 })
  expect(await total(page, '확인 필요')).toBe('5')
  const links = page.getByRole('link', { name: 'POST에서 로그인 확인을 찾지 못했습니다' })
  await expect(links).toHaveCount(0)
  await expect(page.getByRole('listitem').filter({ has: summary })).toContainText('심각도 중간')
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(links).toHaveCount(5)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await links.nth(2).click()
  await expect(page.getByText('item-2/route.ts')).toBeVisible()
  await page.goBack()
  await expect(links).toHaveCount(5)
})
