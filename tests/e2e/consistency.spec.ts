import { expect, test } from '@playwright/test'
import { openLeak, runExample } from './helpers'

const VERIFY = '수정 적용 후 다시 공격하기'
const PUBLIC = '누구나 봐도 되는 데이터예요'

test('검증하지 않은 SQL 옆에 고쳐졌다고 표시하지 않는다', async ({ page }) => {
  await runExample(page)
  await page.getByRole('link', { name: '다른 회원이 messages에서 회원 2명의 연락처를 읽었습니다.' }).click()
  const checkbox = page.getByRole('checkbox', { name: PUBLIC })
  await checkbox.focus()
  await page.keyboard.press('Space')
  await expect(page.getByText('공개 설정을 반영해 다시 점검하는 중입니다.')).toBeVisible()
  await expect(checkbox).toBeFocused()
  // 비활성으로 표시된 동안에도 사용자는 누를 수 있다. Playwright가 기다리지 않게 한다.
  await page.getByRole('button', { name: VERIFY }).click({ force: true })
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('messages의 읽기는 공개 의도로 지정했습니다.', { timeout: 40_000 })
  await page.goBack()
  await page.getByRole('link', { name: /messages에서 다른 회원의 데이터를 수정·삭제/ }).click()
  await expect(page.getByRole('status')).toBeEmpty()
  await expect(page.getByRole('textbox', { name: '수정 SQL' })).toHaveValue(/messages_select_keep/)
  await page.getByRole('button', { name: VERIFY }).click()
  await expect(page.getByRole('status')).toContainText('타인의 접근을 막았고', { timeout: 40_000 })
})

test('읽을 수 있는 컬럼이 바뀌어도 실제로 보이는 것을 보여준다', async ({ page }) => {
  await openLeak(page)
  const editor = page.getByRole('textbox', { name: '수정 SQL' })
  const after = page.getByRole('table', { name: '수정 후', exact: true })
  await editor.fill('revoke select on profiles from anon, authenticated; grant select (id, name) on profiles to anon, authenticated;')
  await page.getByRole('button', { name: VERIFY }).click()
  await expect(page.getByRole('status')).toContainText('여전히 뚫립니다: 읽기', { timeout: 40_000 })
  await expect(after.getByText('남의 정보가 보임')).toHaveCount(2)
  await expect(after.getByText('test-a')).toBeVisible()
  await expect(after.getByText(/010-/)).toHaveCount(0)
})

test('처음으로 돌아가 다시 점검해도 같은 항목을 열 수 있다', async ({ page }) => {
  await openLeak(page)
  await page.getByRole('button', { name: '결과로 돌아가기' }).click()
  await page.getByRole('button', { name: '처음으로' }).click()
  await page.goForward().catch(() => {})
  await page.getByRole('button', { name: '취약한 예제로 체험하기' }).click()
  await expect(page.getByTestId('counts')).toBeVisible({ timeout: 40_000 })
  await page.getByRole('link', { name: /연락처를 읽었습니다/ }).last().click()
  await expect(page.getByRole('button', { name: VERIFY })).toBeVisible()
})
