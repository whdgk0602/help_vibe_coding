import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { upload, zip } from './upload-helpers'

const MIGRATION = 'supabase/migrations/20260101000000_init.sql'
const project = (folder: string) => zip(Object.fromEntries(['package.json', MIGRATION].map((file) => [file, readFileSync(`fixtures/${folder}/${file}`, 'utf8')])))

test('채팅 상대가 남의 이름으로 메시지를 넣는 것을 찾고 수정안을 재검증한다', async ({ page }) => {
  await page.goto('/')
  await upload(page, project('vulnerable/chat-room'))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('chat-room 점검 결과', { timeout: 40_000 })
  await expect(page.getByTestId('counts')).toHaveText(/재현됨\s*1\s*.*판정 불가\s*0/)
  await page.getByRole('link', { name: /같은 chat_rooms에 있는 회원이 chat_messages에 다른 회원 이름으로/ }).click()
  await expect(page.getByText('create policy "send message"').first()).toBeVisible()
  await page.getByRole('button', { name: '수정 적용 후 다시 공격하기' }).click()
  await expect(page.getByRole('status')).toContainText('타인의 접근을 막았고', { timeout: 40_000 })
})

test('보낸 사람을 확인하는 채팅은 알리지 않는다', async ({ page }) => {
  await page.goto('/')
  await upload(page, project('safe/chat-room-ok'))
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('chat-room-ok 점검 결과', { timeout: 40_000 })
  await expect(page.getByTestId('counts')).toHaveText(/재현됨\s*0\s*확인 필요\s*0\s*.*판정 불가\s*0/)
})
