import { expect, test } from '@playwright/test'
import { openLeak, runExample } from './helpers'

const VERIFY = '수정 적용 후 다시 공격하기'

test('수정 전후를 비교하고 재검증한다', async ({ page }) => {
  await openLeak(page)
  const before = page.getByRole('table', { name: '수정 전' })
  await expect(before.getByText('남의 정보가 보임')).toHaveCount(2)
  await page.getByRole('button', { name: VERIFY }).click()
  await expect(page.getByRole('status')).toContainText('타인의 접근을 막았고, 본인은 그대로 쓸 수 있습니다.', { timeout: 40_000 })
  const outcome = page.getByRole('region', { name: '다시 공격한 결과' })
  await expect(outcome).toBeInViewport({ ratio: 0.5 })
  const after = outcome.getByRole('table', { name: '수정 후', exact: true })
  await expect(after.getByText('가려짐')).toHaveCount(2)
  await outcome.getByRole('radio', { name: '본인' }).check()
  await expect(after.getByText('내 정보')).toHaveCount(1)
  await expect(after.getByText('가려짐')).toHaveCount(1)
})

test('잘못 고치면 고쳐졌다고 하지 않고 이유를 알려준다', async ({ page }) => {
  await openLeak(page)
  const editor = page.getByRole('textbox', { name: '수정 SQL' })
  await editor.fill('alter table profiles enable row level security;')
  await page.getByRole('button', { name: VERIFY }).click()
  const status = page.getByRole('status')
  await expect(status).toContainText('아직 고쳐지지 않았습니다.', { timeout: 40_000 })
  await expect(status).toContainText('여전히 뚫립니다: 읽기')
  await expect(page.getByText('타인의 접근을 막았고')).toHaveCount(0)
  await expect(page.getByRole('table', { name: '수정 후', exact: true }).getByText('남의 정보가 보임')).toHaveCount(2)

  await editor.fill('drop policy "프로필은 누구나 볼 수 있음" on profiles;')
  await expect(status).toBeEmpty()
  await page.getByRole('button', { name: VERIFY }).click()
  await expect(status).toContainText('본인이 못 쓰게 됐습니다: 읽기', { timeout: 40_000 })

  await editor.fill('alter tabel x')
  await page.getByRole('button', { name: VERIFY }).click()
  await expect(status).toContainText('수정 SQL을 실행하지 못했습니다', { timeout: 40_000 })
})

test('복사에 실패하면 알려준다', async ({ page }) => {
  await openLeak(page)
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('x')) })
  await page.getByRole('button', { name: '복사' }).click()
  await expect(page.getByText('복사하지 못했습니다. SQL을 직접 선택해 복사하세요.')).toBeVisible()
})

test('확인 필요 항목은 수정 버튼 없이 안내하고, 공개 의도로 바꾸면 통과가 된다', async ({ page }) => {
  await runExample(page)
  await page.getByRole('link', { name: /posts의 데이터를 읽을 수 있습니다/ }).click()
  await expect(page.getByRole('button', { name: VERIFY })).toHaveCount(0)
  await page.getByRole('checkbox', { name: '누구나 봐도 되는 데이터예요' }).check()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('posts의 읽기는 공개 의도로 지정했습니다.', { timeout: 40_000 })
  await expect(page.getByRole('checkbox', { name: '누구나 봐도 되는 데이터예요' })).toBeFocused()
  await page.goBack()
  await expect(page.getByTestId('counts')).toHaveText(/확인 필요\s*0\s*통과\s*5/)
})
