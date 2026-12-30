import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { upload, zip } from './upload-helpers'

const MIGRATION = 'supabase/migrations/20260101000000_init.sql'
const project = (folder: string) => zip(Object.fromEntries(['package.json', MIGRATION].map((file) => [file, readFileSync(`fixtures/${folder}/${file}`, 'utf8')])))

test('자기 주문에 남의 이름으로 후기를 쓰는 것을 찾고 수정안을 재검증한다', async ({ page }) => {
  await page.goto('/')
  await upload(page, project('vulnerable/priced-review'))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('priced-review 점검 결과', { timeout: 40_000 })
  await expect(page.getByTestId('counts')).toHaveText(/재현됨\s*1\s*.*판정 불가\s*0/)
  await page.getByRole('link', { name: /회원이 자기 orders를 가리키며 reviews에 다른 회원 이름으로/ }).click()
  await expect(page.getByText('create policy "review completed order"').first()).toBeVisible()
  await page.getByRole('button', { name: '수정 적용 후 다시 공격하기' }).click()
  await expect(page.getByRole('status')).toContainText('타인의 접근을 막았고', { timeout: 40_000 })
})

test('쓴 사람을 확인하는 후기는 알리지 않는다', async ({ page }) => {
  await page.goto('/')
  await upload(page, project('safe/priced-review-ok'))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('priced-review-ok 점검 결과', { timeout: 40_000 })
  await expect(page.getByTestId('counts')).toHaveText(/재현됨\s*0\s*확인 필요\s*0\s*.*판정 불가\s*0/)
})
