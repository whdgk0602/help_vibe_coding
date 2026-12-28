import { describe, expect, test } from 'vitest'
import { checkSecrets, maskSecrets } from '../../src/core/rules/secrets'
import { jwt, load, PUBLISHABLE, SECRET } from '../helpers/code'

const SERVICE = jwt('service_role')
const check = (files: Record<string, string>) => {
  const loaded = load(files)
  const findings = checkSecrets(loaded.files, loaded.modules)
  const text = JSON.stringify(findings)
  for (const key of [SECRET, SERVICE]) {
    expect(text).not.toContain(key)
    expect(text).not.toContain(key.slice(12, 30))
  }
  return findings
}
const summary = (files: Record<string, string>) => check(files).map((f) => [f.status, f.ruleId, f.location && `${f.location.file}:${f.location.line}`])
const PASSED = [['passed', 'secrets/exposed', undefined]]

describe('브라우저에 노출된 비밀 키', () => {
  test.each([['sb_secret 키', SECRET], ['service_role JWT', SERVICE]])('%s', (_, key) => {
    const [finding, ...others] = check({ 'a.tsx': `'use client'\n\nconst k = '${key}'` })
    expect(others).toEqual([])
    expect(finding).toMatchObject({ status: 'confirmed', severity: 'high', ruleId: 'secrets/exposed', location: { file: 'a.tsx', line: 3 } })
    expect(finding!.fix!.guidance).toContain('코드에서 지우는 것으로 끝나지 않습니다. Supabase에서 키를 새로 만들고 이전 키를 폐기하세요.')
    expect(finding!.evidence).toEqual([{ kind: 'code', excerpt: key === SECRET ? `const k = 'sb_secret_…'` : `const k = 'eyJ…(service_role)'` }])
  })

  test('import를 두 단계 따라가고 경로를 보여준다', () => {
    const [finding] = check({
      'app/page.tsx': `'use client'\nimport { load } from '@/lib/load'; load()`, 'lib/load.ts': `import { db } from './db'; export const load = () => db`,
      'lib/db.ts': `export const db = createClient(url, \`${SECRET}\`)`,
    })
    expect(finding).toMatchObject({ status: 'confirmed', location: { file: 'lib/db.ts', line: 1 } })
    expect(finding!.impact).toContain('app/page.tsx → lib/load.ts → lib/db.ts')
  })

  test('NEXT_PUBLIC_ 변수의 값', () => {
    expect(summary({ '.env.local': `A=1\nNEXT_PUBLIC_KEY="${SECRET}"\nSUPABASE_SERVICE_ROLE_KEY=${SERVICE}` })).toEqual([['confirmed', 'secrets/exposed', '.env.local:2']])
    expect(summary({ 'next.config.js': `module.exports = { env: { NEXT_PUBLIC_KEY: '${SERVICE}' } }` })).toEqual([['confirmed', 'secrets/exposed', 'next.config.js:1']])
  })

  test('pages 폴더의 화면은 지시문이 없어도 브라우저 코드다', () => {
    expect(summary({ 'pages/a.tsx': `import { k } from '../k'; export default () => k`, 'k.ts': `export const k = '${SECRET}'` })).toEqual([['confirmed', 'secrets/exposed', 'k.ts:1']])
    expect(summary({
      'pages/a.tsx': `import { k } from '../k'; export default () => null\nexport async function getServerSideProps() { return use(k, '${SERVICE}') }`,
      'k.ts': `export const k = '${SECRET}'`, 'pages/api/b.ts': `const k = '${SECRET}'`,
    }).map(([status]) => status)).toEqual(['needs_review', 'needs_review', 'needs_review'])
  })
})

describe('브라우저에 들어가지 않는 코드', () => {
  const lib = `export const db = createClient(url, '${SECRET}'); export async function act() {}`
  test.each([
    ['서버 함수 파일', { 'a.tsx': `'use client'\nimport { act } from './b'; act()`, 'b.ts': `'use server'\nimport { db } from './lib'; export async function act() { db }`, 'lib.ts': lib }],
    ['server-only', { 'a.tsx': `'use client'\nimport { act } from './lib'; act()`, 'lib.ts': `import 'server-only'; ${lib}` }],
    ['타입만 가져옴', { 'a.tsx': `'use client'\nimport { DB } from './lib'; const a: DB = 1`, 'lib.ts': lib }],
    ['브라우저 코드의 주석', { 'a.tsx': `'use client'\n// ${SECRET}` }],
    ['이름만 pages인 폴더', { 'src/features/pages/a.tsx': lib }],
    ['서버 코드', { 'lib.ts': lib }],
    ['SQL', { 'supabase/migrations/1.sql': `select net.http_post('${SERVICE}')` }],
    ['예시 환경 변수 파일', { '.env.example': `KEY=${SECRET}` }],
  ] as [string, Record<string, string>][])('%s → 확인 필요', (_, files) =>
    expect(check(files)).toMatchObject([{ status: 'needs_review', severity: 'medium', ruleId: 'secrets/hardcoded' }]))

  test('쓰지 않아도 다시 내보내면 빌드에 남는다', () =>
    expect(summary({ 'a.tsx': `'use client'\nimport { x } from './i'; x()`, 'i.ts': `export { x } from './x'; export { db } from './lib'`, 'x.ts': 'export const x = 1', 'lib.ts': lib })).toEqual([['confirmed', 'secrets/exposed', 'lib.ts:1']]))

  test('pages에서 데이터 함수만 쓰는 값', () =>
    expect(summary({ 'pages/a.tsx': `const db = createClient(url, '${SECRET}')\nexport default () => null\nexport async function getServerSideProps() { return db.x() }` })).toEqual([['needs_review', 'secrets/hardcoded', 'pages/a.tsx:1']]))

  test('다시 내보낸 이름을 쓰면 따라간다', () =>
    expect(summary({ 'a.tsx': `'use client'\nimport { y } from './i'; y()`, 'i.ts': `export { x } from './x'; export { db as y } from './lib'; export * from './x'`, 'x.ts': 'export const x = 1', 'lib.ts': lib }))
      .toEqual([['confirmed', 'secrets/exposed', 'lib.ts:1']]))
})

describe('비밀 키 이름의 공개 변수', () => {
  const page = (name: string) => `'use client'\nconst k = process.env.${name}`
  test('값을 모르면 확인 필요', () =>
    expect(check({ 'a.tsx': page('NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY') })).toMatchObject([{ status: 'needs_review', severity: 'high', ruleId: 'secrets/public-name', location: { line: 2 } }]))
  test('값이 비밀 키면 확인됨 하나만, 공개용 키면 문제없음', () => {
    expect(summary({ 'a.tsx': page('NEXT_PUBLIC_SECRET'), '.env': `NEXT_PUBLIC_SECRET=${SECRET}` })).toEqual([['confirmed', 'secrets/exposed', '.env:1']])
    expect(summary({ 'a.tsx': page('NEXT_PUBLIC_SECRET'), '.env': `NEXT_PUBLIC_SECRET=${PUBLISHABLE}` })).toEqual(PASSED)
  })
  test('값이 있어도 공개용 키인지 알 수 없으면 확인 필요', () => {
    for (const value of ['some-real-jwt-secret-value', '$SUPABASE_SERVICE_ROLE_KEY'])
      expect(summary({ 'a.tsx': page('NEXT_PUBLIC_SUPABASE_JWT_SECRET'), '.env': `NEXT_PUBLIC_SUPABASE_JWT_SECRET=${value}` })).toEqual([['needs_review', 'secrets/public-name', 'a.tsx:2']])
  })
  test('서버 코드만 쓰면 보고하지 않는다', () => expect(summary({ 'a.ts': page('NEXT_PUBLIC_SECRET').slice(13) })).toEqual(PASSED))
})

test.each([
  ['공개용 키', `'${PUBLISHABLE}' + '${jwt('anon')}'`],
  ['예시 값', `'sb_secret_xxxxxxxxxxxxxxxxxxxxxxxx' + 'sb_secret_your-service-role-key-here' + 'eyJhbGciOi.eyJ.x'`],
  ['로컬 개발용 기본 키', `'${jwt('service_role', 'supabase-demo')}'`],
])('보고하지 않는다: %s', (_, code) => expect(summary({ 'a.tsx': `'use client'\nconst k = ${code}` })).toEqual(PASSED))

test('서버용 환경 변수의 비밀 키는 있어야 할 자리에 있는 것이다', () =>
  expect(summary({ 'example-app/.env': `SUPABASE_SERVICE_ROLE_KEY=${SERVICE}\n# NEXT_PUBLIC_OLD=${SECRET}`, 'a.ts': '' })).toEqual(PASSED))

test('코드가 없으면 결과도 없다', () => expect(check({ 'supabase/migrations/1.sql': 'select 1' })).toEqual([]))

test('public 폴더의 파일은 그대로 공개된다', () =>
  expect(summary({ 'web/public/app.js': `const k = '${SECRET}'`, 'src/public/a.js': '' })).toEqual([['confirmed', 'secrets/exposed', 'web/public/app.js:1']]))

test('이름 없이 서로 import하는 파일에서 멈추지 않는다', () =>
  expect(summary({ 'a.tsx': `'use client'\nimport './b'`, 'b.ts': `import './c'`, 'c.ts': `import './b'` })).toEqual(PASSED))

test('키처럼 보이는 글자가 길게 이어져도 빨리 끝난다', () => {
  const started = performance.now()
  maskSecrets('eyJ'.repeat(200_000))
  maskSecrets('eyJa.'.repeat(100_000))
  expect(performance.now() - started).toBeLessThan(1000)
})

test('키를 가려도 줄 수와 공개용 키는 그대로다', () =>
  expect(maskSecrets(`a '${SECRET}'\nb '${SERVICE}' ${PUBLISHABLE}`)).toBe(`a 'sb_secret_…'\nb 'eyJ…(service_role)' ${PUBLISHABLE}`))
