import { expect, test } from '@playwright/test'
import { LEAK, openLeak, runExample } from './helpers'

test('버튼 한 번으로 재현 결과까지 간다', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('내 앱, 다른 회원이 들여다볼 수 있을까?')
  await expect(page.getByText('코드는 이 브라우저 안에서만 분석됩니다.')).toBeVisible()
  await expect(page.getByText('지어낸 예시입니다')).toBeVisible()
  await page.getByRole('button', { name: '취약한 예제로 체험하기' }).click()
  for (const step of ['DB 준비', 'SQL 실행', '테스트 회원 만들기', '공격 재현']) await expect(page.getByText(step, { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: LEAK })).toBeVisible({ timeout: 40_000 })
  await expect(page.getByTestId('counts')).toHaveText(/재현됨\s*4\s*확인 필요\s*1\s*통과\s*4\s*판정 불가\s*0/)
  await expect(page.getByText('이 결과는 모든 취약점을 찾거나 안전을 보장하지 않습니다.')).toBeVisible()
})

test('시작 화면에서 시점을 바꾸면 보이는 행이 달라진다', async ({ page }) => {
  await page.goto('/')
  const table = page.getByRole('table')
  await page.getByRole('radio', { name: '비회원' }).check()
  await expect(table.getByText('010-', { exact: false })).toHaveCount(2)
  await expect(table.getByText('남의 정보가 보임')).toHaveCount(2)
  await page.getByRole('radio', { name: '본인' }).check()
  await expect(table.getByText('남의 정보가 보임')).toHaveCount(1)
})

test('진행 중 취소하고 다시 시작할 수 있다', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '취약한 예제로 체험하기' }).click()
  await page.getByRole('button', { name: '취소' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('내 앱, 다른 회원이 들여다볼 수 있을까?')
  await page.getByRole('button', { name: '취약한 예제로 체험하기' }).click()
  await expect(page.getByRole('link', { name: LEAK })).toBeVisible({ timeout: 40_000 })
})

test('뒤로 가기로 상세에서 결과로 돌아온다', async ({ page }) => {
  await openLeak(page)
  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: '동네 중고거래 점검 결과' })).toBeVisible()
  await page.goForward()
  await expect(page.getByRole('heading', { level: 1, name: LEAK })).toBeVisible()
})

test('엔진을 불러오지 못하면 이유를 알리고 다시 시도할 수 있다', async ({ context, page }) => {
  await context.route(/\.wasm/, (route) => route.abort())
  await page.goto('/')
  await page.getByRole('button', { name: '취약한 예제로 체험하기' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('분석 도구를 불러오지 못했습니다.', { timeout: 40_000 })
  await context.unroute(/\.wasm/)
  await page.getByRole('button', { name: '다시 시도' }).click()
  await expect(page.getByRole('link', { name: LEAK })).toBeVisible({ timeout: 40_000 })
})

test('좁은 화면에서도 가로로 넘치지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  await runExample(page)
  expect(await overflow()).toBe(0)
  await page.getByRole('link', { name: LEAK }).click()
  expect(await overflow()).toBe(0)
})
