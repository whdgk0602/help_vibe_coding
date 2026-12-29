import { expect, test } from '@playwright/test'
import { LEAK } from './helpers'

test('화면이 뜨자마자 눌러도 점검을 시작한다', async ({ page }) => {
  await page.addInitScript(() => {
    let clicked = false
    const click = () => {
      const button = [...document.querySelectorAll('button')].find((one) => one.textContent?.includes('취약한 예제로 체험하기'))
      if (clicked || !button || !Object.keys(button).some((key) => key.startsWith('__reactProps'))) return
      clicked = true
      button.click()
    }
    // React는 화면을 연결하면 개발자 도구에 알린다. useEffect는 그 뒤에 실행되므로, 그 사이에 누른다.
    Object.assign(window, { __REACT_DEVTOOLS_GLOBAL_HOOK__: {
      supportsFiber: true, renderers: new Map(), inject: () => 1,
      onCommitFiberRoot: () => queueMicrotask(click), onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
    } })
  })
  await page.goto('/')
  const alert = page.getByRole('main').getByRole('alert')
  const result = page.getByRole('link', { name: LEAK })
  await expect(result.or(alert)).toBeVisible({ timeout: 40_000 })
  await expect(alert).toHaveCount(0)
})
