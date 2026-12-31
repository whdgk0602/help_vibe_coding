import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { upload, zip } from './upload-helpers'

const MIGRATION = 'supabase/migrations/20260101000000_init.sql'
const project = (folder: string) => zip(Object.fromEntries(['package.json', MIGRATION].map((file) => [file, readFileSync(`fixtures/${folder}/${file}`, 'utf8')])))

test('아무나 부를 수 있는 함수로 남의 데이터를 읽고 지운다', async ({ page }) => {
  await page.goto('/')
  await upload(page, project('vulnerable/open-function'))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('open-function 점검 결과', { timeout: 40_000 })
  await expect(page.getByTestId('counts')).toHaveText(/재현됨\s*2\s*.*판정 불가\s*0/)
  await expect(page.getByRole('link', { name: /비회원이 delete_client 함수로 다른 회원의 clients 데이터를 삭제했습니다/ })).toBeVisible()
  await page.getByRole('link', { name: /비회원이 get_client 함수로 다른 회원의 연락처를 읽었습니다/ }).click()
  await expect(page.getByText('create function public.get_client').first()).toBeVisible()
  await expect(page.getByText('시도 안 함')).toHaveCount(0)
  await expect(page.getByText(/user_id = auth\.uid\(\)를 더합니다/)).toBeVisible()
})

test('주인을 확인하는 함수는 통과로 둔다', async ({ page }) => {
  await page.goto('/')
  await upload(page, project('safe/open-function-ok'))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('open-function-ok 점검 결과', { timeout: 40_000 })
  await expect(page.getByTestId('counts')).toHaveText(/재현됨\s*0\s*확인 필요\s*0\s*.*판정 불가\s*0/)
})
