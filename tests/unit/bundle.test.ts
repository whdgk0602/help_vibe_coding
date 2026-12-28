import { describe, expect, test } from 'vitest'
import { checkSecrets } from '../../src/core/rules/secrets'
import { load, SECRET } from '../helpers/code'

/** 기대 결과는 Next.js 16.5.3으로 실제로 빌드해 브라우저 JS에서 키를 찾은 결과다. */
const check = (files: Record<string, string>) => {
  const loaded = load(files)
  return checkSecrets(loaded.files, loaded.modules)
}
const statuses = (files: Record<string, string>) => check(files).map((f) => f.status)

const CALL = `import { createClient } from '@supabase/supabase-js'\nexport const admin = createClient('u', '${SECRET}', {})`
const INDEX = `export { browser } from './browser'\nexport { admin } from './admin'`
const barrel = (admin: string, index = INDEX, client = `import { browser } from './lib'; browser()`) => ({
  'package.json': '{"name":"app"}', 'app/c.tsx': `'use client'\n${client.replace("'./lib'", "'../lib'")}`,
  'lib/index.ts': index, 'lib/browser.ts': `export const browser = () => 1`, 'lib/admin.ts': admin,
})

describe('함께 내보내는 관리자 파일', () => {
  test.each([
    ['호출', CALL],
    ['환경 변수가 없을 때 쓰는 값', `const k = process.env.A ?? '${SECRET}'\nexport const admin = createClient('u', k)`],
    ['new', `export const admin = new Client('u', '${SECRET}')`],
    ['객체 안의 new', `export const admin = { h: new Headers({ apikey: '${SECRET}' }) }`],
  ])('불러오면 실행된다: %s → 확인됨', (_, admin) => expect(statuses(barrel(admin))).toEqual(['confirmed']))

  test.each([
    ['문자열', `export const admin = '${SECRET}'`],
    ['객체', `export const admin = { key: '${SECRET}' }`],
    ['함수', `export function admin() { return createClient('u', '${SECRET}') }`],
    ['화살표 함수', `export const admin = () => createClient('u', '${SECRET}')`],
    ['PURE 표시', `export const admin = /* @__PURE__ */ createClient('u', '${SECRET}')`],
    ['함수만 쓰는 상수', `const k = '${SECRET}'\nexport const admin = () => createClient('u', k)\nglobalThis.a = 1`],
    ['server-only', `import 'server-only'\n${CALL}`],
  ])('빌드에서 빠진다: %s → 확인 필요', (_, admin) => expect(statuses(barrel(admin))).toEqual(['needs_review']))

  test.each([
    ['export *', `export * from './browser'\nexport * from './admin'`],
    ['import 뒤 export', `import { browser } from './browser'\nimport { admin } from './admin'\nexport { browser, admin }`],
    ['import만', `import './admin'\nexport { browser } from './browser'`],
  ])('index의 모양: %s → 확인됨', (_, index) => expect(statuses(barrel(CALL, index))).toEqual(['confirmed']))

  test('한 단계 더 거치거나 기본 내보내기여도 찾는다', () => {
    expect(statuses({ ...barrel(CALL, `export { browser } from './browser'\nexport * from './more'`), 'lib/more.ts': `export { admin } from './admin'` })).toEqual(['confirmed'])
    expect(statuses(barrel(`export default createClient('u', '${SECRET}')`, `export { browser } from './browser'\nexport { default as admin } from './admin'`))).toEqual(['confirmed'])
  })

  test('거쳐 간 파일을 모두 보여준다', () =>
    expect(check(barrel(CALL))[0]!.impact).toContain('app/c.tsx → lib/index.ts → lib/admin.ts'))

  test.each([
    ['이름공간', `import * as lib from './lib'; lib.browser()`, CALL, 'confirmed'],
    ['이름공간으로 쓰지 않는 문자열', `import * as lib from './lib'; lib.browser()`, `export const admin = '${SECRET}'`, 'needs_review'],
    ['이름공간을 통째로 넘김', `import * as lib from './lib'; use(lib)`, `export const admin = '${SECRET}'`, 'confirmed'],
    ['동적 import', `import('./lib').then((m) => m.browser())`, `export const admin = '${SECRET}'`, 'confirmed'],
  ])('불러오는 방법: %s', (_, client, admin, status) => expect(statuses(barrel(admin, INDEX, client))).toEqual([status]))

  test('부작용이 없다고 표시한 앱에서는 빠진다', () => {
    for (const value of ['false', '["*.css"]']) expect(statuses({ ...barrel(CALL), 'package.json': `{"name":"app","sideEffects":${value}}` })).toEqual(['needs_review'])
    expect(statuses({ ...barrel(CALL), 'package.json': '{"name":"app","sideEffects":true}' })).toEqual(['confirmed'])
    expect(statuses({ ...barrel(CALL), 'package.json': '{"name":"app","sideEffects":false}', 'lib/package.json': '{"name":"lib"}' })).toEqual(['confirmed'])
  })
})

describe('불러온 파일에서 쓰지 않는 선언', () => {
  const same = (body: string) => ({ 'app/c.tsx': `'use client'\nimport { ok } from '../lib'; ok()`, 'lib.ts': `${body}\nexport const ok = () => 1` })
  test.each([
    ['호출', `export const admin = createClient('u', '${SECRET}')`],
    ['상수를 거친 호출', `const k = '${SECRET}'\nexport const admin = createClient('u', k)`],
    ['바로 실행하는 함수', `(() => { start('${SECRET}') })()`],
  ])('실행된다: %s → 확인됨', (_, body) => expect(statuses(same(body))).toEqual(['confirmed']))
  test.each([
    ['문자열', `export const KEY = '${SECRET}'`],
    ['객체', `export const cfg = { key: '${SECRET}' }`],
    ['함수', `export function admin() { return createClient('u', '${SECRET}') }`],
    ['내보내지 않는 상수', `const KEY = '${SECRET}'`],
    ['한 선언의 다른 이름', `const a = 1, KEY = '${SECRET}'`],
  ])('빠진다: %s → 확인 필요', (_, body) => expect(statuses(same(body))).toEqual(['needs_review']))

  test('쓰는 이름에서 이어지면 확인됨', () => {
    expect(statuses({ 'c.tsx': `'use client'\nimport { a as b } from './lib'; b()`, 'lib.ts': `const KEY = '${SECRET}'\nfunction get() { return KEY }\nconst inner = () => get()\nexport { inner as a }` })).toEqual(['confirmed'])
    expect(statuses({ 'c.tsx': `'use client'\nimport lib from './lib'; lib.x`, 'lib.ts': `const { x } = { x: '${SECRET}' }\nexport default { x }` })).toEqual(['confirmed'])
    expect(statuses({ 'c.jsx': `'use client'\nconst lib = require('./lib'); lib.x`, 'lib.js': `module.exports = { x: '${SECRET}' }` })).toEqual(['confirmed'])
  })
  test('쓰지 않는 함수가 불러오는 파일은 따라가지 않는다', () =>
    expect(statuses({ 'c.tsx': `'use client'\nimport { ok } from './lib'; ok()`, 'lib.ts': `import { KEY } from './key'\nexport const ok = 1\nexport const admin = () => KEY`, 'key.ts': `export const KEY = '${SECRET}'` })).toEqual(['needs_review']))
})

test('서로 다시 내보내는 파일이 많아도 빨리 끝난다', () => {
  const files: Record<string, string> = { 'c.tsx': `'use client'\nimport { x0 } from './m0'; x0()` }
  for (let i = 0; i < 400; i++) files[`m${i}.ts`] = `export * from './m${(i + 1) % 400}'\nexport * from './m${(i * 7) % 400}'\nexport const x${i} = () => ${i}`
  const loaded = load(files)
  const started = performance.now()
  checkSecrets(loaded.files, loaded.modules)
  expect(performance.now() - started).toBeLessThan(2000)
})
