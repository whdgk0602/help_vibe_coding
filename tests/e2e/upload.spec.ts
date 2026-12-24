import { expect, type Page, test } from '@playwright/test'
import { SECRET } from '../helpers/code'
import { upload, VULNERABLE, zip } from './upload-helpers'

const heading = (page: Page) => page.getByRole('heading', { level: 1 })
const UPLOAD = '내 프로젝트 ZIP 올리기'

test('취약한 프로젝트를 올려 세 가지 점검 결과를 보고 재검증한다', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('최대 20MB. node_modules와 .next는 빼고 압축하세요.')).toBeVisible()
  await upload(page, VULNERABLE)
  await expect(heading(page)).toHaveText('my-shop 점검 결과', { timeout: 40_000 })
  await expect(page.getByTestId('counts')).toHaveText(/재현됨\s*3\s*확인됨\s*1\s*확인 필요\s*1\s*통과\s*0\s*판정 불가\s*0/)
  expect(await page.content()).not.toContain(SECRET)

  await page.getByRole('link', { name: '관리자 키가 브라우저에 노출됩니다' }).click()
  await expect(page.getByRole('heading', { name: '근거가 된 코드' })).toBeVisible()
  await expect(page.getByText('lib/admin.ts 1번째 줄')).toBeVisible()
  await expect(page.getByText('이전 키를 폐기하세요')).toBeVisible()
  await expect(page.getByRole('button', { name: '수정 적용 후 다시 공격하기' })).toHaveCount(0)
  expect(await page.content()).not.toContain(SECRET)

  await page.goBack()
  await page.getByRole('link', { name: /POST에서 로그인 확인을 찾지 못했습니다/ }).click()
  await expect(page.getByText(/insert\(await req\.json\(\)\)/)).toBeVisible()

  await page.goBack()
  await page.getByRole('link', { name: /profiles/ }).first().click()
  await page.getByRole('button', { name: '수정 적용 후 다시 공격하기' }).click()
  await expect(page.getByRole('status')).toContainText('타인의 접근을 막았고', { timeout: 40_000 })
})

test('코드만 있으면 DB는 판정 불가로 두고 코드 결과를 보여준다', async ({ page }) => {
  await page.goto('/')
  await upload(page, zip({ 'package.json': JSON.stringify({ name: 'only-code', dependencies: { next: '16.0.0' } }), 'app/api/a/route.ts': `export async function POST() { await db.from('a').insert({}) }` }))
  await expect(page.getByRole('link', { name: 'DB 접근 규칙을 점검하지 못했습니다' })).toBeVisible()
  await expect(page.getByRole('link', { name: /POST에서 로그인 확인을/ })).toBeVisible()
  await expect(page.getByTestId('counts')).toHaveText(/재현됨\s*0\s*확인 필요\s*1\s*통과\s*1\s*판정 불가\s*1/)
})

test('열 수 없는 파일은 이유를 알리고 같은 이름의 파일을 다시 올릴 수 있다', async ({ page }) => {
  await page.goto('/')
  await upload(page, Buffer.from('hello'))
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('ZIP 파일을 열 수 없습니다. 압축을 다시 만들어 올려 주세요.')
  await expect(page.getByRole('button', { name: '취약한 예제로 체험하기' })).toBeVisible()
  await upload(page, Buffer.alloc(21 * 1024 ** 2))
  await expect(page.getByRole('main').getByRole('alert')).toContainText('파일이 너무 큽니다.')
  await upload(page, VULNERABLE)
  await expect(heading(page)).toHaveText('my-shop 점검 결과', { timeout: 40_000 })
})

test('키보드로 파일을 고르고, 점검하다 취소할 수 있다', async ({ page }) => {
  await page.goto('/')
  await expect.poll(() => page.workers().length).toBe(1) // 화면이 준비되기를 기다린다.
  await page.getByRole('button', { name: UPLOAD }).focus()
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.press('Enter')
  await (await chooser).setFiles({ name: 'a.zip', mimeType: 'application/zip', buffer: VULNERABLE })
  await expect(page.getByText('코드 분석', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '취소' }).click()
  await expect(heading(page)).toHaveText('내 앱, 다른 회원이 들여다볼 수 있을까?')
  await page.waitForTimeout(1500)
  await expect(heading(page)).toHaveText('내 앱, 다른 회원이 들여다볼 수 있을까?')
})

test('끌어다 놓아 올린다', async ({ page }) => {
  await page.goto('/')
  await expect.poll(() => page.workers().length).toBe(1) // 화면이 준비되기를 기다린다.
  const data = await page.evaluateHandle((bytes) => {
    const transfer = new DataTransfer()
    transfer.items.add(new File([new Uint8Array(bytes)], 'a.zip'))
    return transfer
  }, [...VULNERABLE])
  await page.dispatchEvent('body', 'dragover', { dataTransfer: data })
  await expect(page.getByText('여기에 놓으면 점검을 시작합니다.')).toBeVisible()
  await page.dispatchEvent('body', 'drop', { dataTransfer: data })
  await expect(heading(page)).toHaveText('my-shop 점검 결과', { timeout: 40_000 })
})

test('이름에 HTML을 넣어도 글자로만 보이고, 좁은 화면에서 넘치지 않는다', async ({ page }) => {
  const evil = '<img src=x onerror=alert(1)>'
  let dialogs = 0
  page.on('dialog', (dialog) => { dialogs++; void dialog.dismiss() })
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  await upload(page, zip({
    'package.json': JSON.stringify({ name: evil, dependencies: { next: '1' } }), [`app/${evil}/route.ts`]: `export async function POST() { await db.from('${'긴이름'.repeat(60)}').insert({}) }`,
    'supabase/migrations/1.sql': `create table "${evil}"(id uuid primary key references auth.users, phone text default '${evil}'); select * from ${'없는테이블'.repeat(12)};`,
  }))
  await expect(heading(page)).toHaveText(`${evil} 점검 결과`, { timeout: 40_000 })
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(await overflow()).toBe(0)
  for (const name of [/회원|비회원|누구나|img/, /POST에서/]) {
    await page.getByRole('link', { name }).first().click()
    await expect(page.getByRole('button', { name: '결과로 돌아가기' })).toBeVisible()
    expect(await overflow()).toBe(0)
    await page.goBack()
  }
  expect(await page.locator('main img').count()).toBe(0)
  expect(dialogs).toBe(0)
})
