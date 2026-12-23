import { expect, test } from '@playwright/test'

test('브라우저 Worker에서 RLS가 재현된다', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('smoke')).toHaveText('{"openB":1,"fixedB":0,"fixedA":1}', { timeout: 30_000 })
})
