import { expect, type Page, test } from '@playwright/test'
import { LEAK } from './helpers'

async function tabTo(page: Page, name: string) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    const current = await page.evaluate(() => document.activeElement?.textContent ?? '')
    if (current.includes(name)) return
  }
  throw new Error(`Tab으로 "${name}"에 닿지 못했습니다`)
}
const focused = (page: Page) => page.evaluate(() => `${document.activeElement?.tagName} ${document.activeElement?.textContent}`)

test('키보드만으로 시작부터 재검증까지 간다', async ({ page }) => {
  await page.goto('/')
  await tabTo(page, '취약한 예제로 체험하기')
  await page.keyboard.press('Enter')
  await expect.poll(() => focused(page), { timeout: 40_000 }).toBe('H1 동네 중고거래 점검 결과')
  await tabTo(page, LEAK)
  await page.keyboard.press('Enter')
  await expect.poll(() => focused(page)).toBe(`H1 ${LEAK}`)
  await tabTo(page, '수정 적용 후 다시 공격하기')
  await page.keyboard.press('Space')
  await expect(page.getByRole('status')).toContainText('타인의 접근을 막았고', { timeout: 40_000 })
  await expect.poll(() => focused(page)).toContain('수정 적용 후 다시 공격하기')
})
