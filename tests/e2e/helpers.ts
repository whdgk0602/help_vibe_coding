import { expect, type Page } from '@playwright/test'

export const LEAK = '비회원이 profiles에서 회원 2명의 연락처를 읽었습니다.'

export async function runExample(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: '취약한 예제로 체험하기' }).click()
  await expect(page.getByRole('heading', { level: 1, name: '동네 중고거래 점검 결과' })).toBeVisible({ timeout: 40_000 })
}

export async function openLeak(page: Page) {
  await runExample(page)
  await page.getByRole('link', { name: LEAK }).click()
  await expect(page.getByRole('heading', { level: 1, name: LEAK })).toBeVisible()
}
