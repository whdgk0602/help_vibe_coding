import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from '@playwright/test'
import { openLeak } from './helpers'

test('페이지와 Worker 모두 외부로 요청을 보낼 수 없다', async ({ page }) => {
  let received = 0
  const outside = createServer((_req, res) => {
    received++
    res.setHeader('access-control-allow-origin', '*').end()
  }).listen(0, '127.0.0.1')
  await new Promise((resolve) => outside.once('listening', resolve))
  const url = `http://127.0.0.1:${(outside.address() as AddressInfo).port}/`
  const send = (target: string) => fetch(target).then(() => 'sent', () => 'blocked')

  await page.goto('/')
  await expect.poll(() => page.workers().length).toBe(1)
  expect(await page.evaluate(send, url)).toBe('blocked')
  expect(await page.workers()[0]!.evaluate(send, url)).toBe('blocked')
  expect(received).toBe(0)
  outside.close()
})

test('체험하는 동안 파일을 받기만 하고 아무것도 저장하지 않는다', async ({ page, baseURL }) => {
  const requests: string[] = []
  page.on('request', (request) => requests.push(`${request.method()} ${new URL(request.url()).origin}`))
  await openLeak(page)
  await page.getByRole('button', { name: '수정 적용 후 다시 공격하기' }).click()
  await expect(page.getByRole('status')).toContainText('타인의 접근을 막았고', { timeout: 40_000 })
  expect([...new Set(requests)]).toEqual([`GET ${baseURL}`])
  expect(await page.evaluate(async () => [localStorage.length, sessionStorage.length, (await indexedDB.databases()).length, document.cookie]))
    .toEqual([0, 0, 0, ''])
})
