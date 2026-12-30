import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { upload, zip } from './upload-helpers'

const MIGRATION = 'supabase/migrations/20260101000000_init.sql'
const project = (folder: string) => zip(Object.fromEntries(['package.json', MIGRATION].map((file) => [file, readFileSync(`fixtures/${folder}/${file}`, 'utf8')])))

test('뷰로 새는 남의 이메일을 찾고 수정안을 재검증한다', async ({ page }) => {
  await page.goto('/')
  await upload(page, project('vulnerable/leaky-view'))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('leaky-view 점검 결과', { timeout: 40_000 })
  await expect(page.getByTestId('counts')).toHaveText(/재현됨\s*1\s*.*판정 불가\s*0/)
  await page.getByRole('link', { name: /비회원이 client_totals 뷰로 다른 회원의 이메일을 읽었습니다/ }).click()
  await expect(page.getByText('create view public.client_totals').first()).toBeVisible()
  await expect(page.getByText('시도 안 함')).toHaveCount(0)
  await page.getByRole('button', { name: '수정 적용 후 다시 공격하기' }).click()
  await expect(page.getByRole('status')).toContainText('타인의 접근을 막았고', { timeout: 40_000 })
})

test('읽는 사람의 권한을 따르는 뷰는 알리지 않는다', async ({ page }) => {
  await page.goto('/')
  await upload(page, project('safe/leaky-view-ok'))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('leaky-view-ok 점검 결과', { timeout: 40_000 })
  await expect(page.getByTestId('counts')).toHaveText(/재현됨\s*0\s*확인 필요\s*0\s*.*판정 불가\s*0/)
})
