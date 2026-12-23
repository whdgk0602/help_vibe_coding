import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test } from '@playwright/test'
import { SECRET } from '../helpers/code'
import { openLeak } from './helpers'
import { MARKER, upload, VULNERABLE } from './upload-helpers'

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

test('올린 프로젝트를 점검하고 재검증하는 동안 내용을 보내거나 저장하지 않는다', async ({ page, baseURL }) => {
  const requests: { method: string; url: string; body: string | null }[] = []
  const logs: string[] = []
  page.context().on('request', (request) => requests.push({ method: request.method(), url: request.url(), body: request.postData() }))
  page.on('console', (message) => logs.push(message.text()))
  await page.goto('/')
  await upload(page, VULNERABLE)
  await page.getByRole('link', { name: /profiles/ }).first().click({ timeout: 40_000 })
  await page.getByRole('button', { name: '수정 적용 후 다시 공격하기' }).click()
  await expect(page.getByRole('status')).toContainText('타인의 접근을 막았고', { timeout: 40_000 })

  expect([...new Set(requests.map((r) => `${r.method} ${new URL(r.url).origin} ${r.body}`))]).toEqual([`GET ${baseURL} null`])
  const seen = JSON.stringify([requests, logs, page.url()])
  for (const text of [MARKER, SECRET, 'my-shop']) expect(seen).not.toContain(text)
  expect(await page.evaluate(async () => [localStorage.length, sessionStorage.length, (await indexedDB.databases()).length, (await caches.keys()).length, document.cookie]))
    .toEqual([0, 0, 0, 0, ''])
})

test('분석 Worker도 외부로 요청을 보낼 수 없고, 분석이 끝나면 사라진다', async ({ page }) => {
  await page.goto('/')
  await expect.poll(() => page.workers().length).toBe(1)
  const created = page.waitForEvent('worker')
  await upload(page, VULNERABLE)
  const worker = await created
  const url = worker.url()
  await expect(page.getByTestId('counts')).toBeVisible({ timeout: 40_000 })
  expect(page.workers()).toHaveLength(1)
  // 같은 스크립트로 Worker를 다시 만들어 같은 제한을 받는지 본다.
  const again = page.waitForEvent('worker')
  await page.evaluate((script) => { new Worker(script, { type: 'module' }) }, url)
  expect(await (await again).evaluate(() => fetch('http://127.0.0.1:9/').then(() => 'sent', () => 'blocked'))).toBe('blocked')
  const violation = await (await again).evaluate(() => new Promise((resolve) => {
    addEventListener('securitypolicyviolation', (event) => resolve((event as SecurityPolicyViolationEvent).effectiveDirective))
    fetch('http://127.0.0.1:9/').catch(() => setTimeout(() => resolve('none'), 1000))
  }))
  expect(violation).toBe('connect-src')
})
