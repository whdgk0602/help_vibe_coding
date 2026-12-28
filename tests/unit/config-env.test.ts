import { describe, expect, test } from 'vitest'
import { checkSecrets } from '../../src/core/rules/secrets'
import { jwt, load, PUBLISHABLE, SECRET } from '../helpers/code'

/** 기대 결과는 Next.js 16.5.3으로 실제로 빌드해 브라우저 JS에서 키를 찾은 결과다. */
const check = (files: Record<string, string>) => {
  const loaded = load(files)
  const findings = checkSecrets(loaded.files, loaded.modules)
  expect(JSON.stringify(findings)).not.toContain(SECRET.slice(12, 30))
  return findings
}
const summary = (files: Record<string, string>) => check(files).map((f) => [f.status, f.ruleId, f.location && `${f.location.file}:${f.location.line}`])
const LITERAL = `module.exports = {\n  env: {\n    KEY: '${SECRET}',\n  },\n}`
const USE = `'use client'\nfetch(process.env.KEY)`
const CONFIRMED = [['confirmed', 'secrets/exposed', 'next.config.js:3']]
const REVIEW = [['needs_review', 'secrets/hardcoded', 'next.config.js:3']]

describe('env에 적은 키를 브라우저 코드가 쓴다', () => {
  test.each([
    ['점', USE], ['대괄호', `'use client'\nfetch(process.env['KEY'])`], ['물음표', `'use client'\nfetch(process.env?.KEY)`],
    ['느낌표', `'use client'\nfetch(process.env.KEY!)`], ['템플릿', `'use client'\nfetch(\`Bearer \${process.env.KEY}\`)`],
    ['다른 이름에 담음', `'use client'\nconst env = process.env\nfetch(env.KEY)`],
  ])('%s → 확인됨', (_, code) => expect(summary({ 'next.config.js': LITERAL, 'app/c.tsx': code })).toEqual(CONFIRMED))

  test('도우미 파일과 pages의 화면', () => {
    expect(summary({ 'next.config.js': LITERAL, 'app/c.tsx': `'use client'\nimport { up } from '../lib'; up()`, 'lib.ts': `export const up = () => fetch(process.env.KEY)` })).toEqual(CONFIRMED)
    expect(summary({ 'next.config.js': LITERAL, 'app/c.tsx': `'use client'\nimport { ok } from '../lib'; ok()`, 'lib.ts': `export const admin = createClient('u', process.env.KEY)\nexport const ok = () => 1` })).toEqual(CONFIRMED)
    expect(summary({ 'next.config.js': LITERAL, 'pages/a.tsx': `export default () => <a href={process.env.KEY}/>` })).toEqual(CONFIRMED)
  })
  test('변수 이름과 경로를 보여준다', () => {
    const [finding] = check({ 'next.config.js': LITERAL, 'app/c.tsx': `'use client'\nimport { up } from '../lib'; up()`, 'lib.ts': `export const up = () => fetch(process.env.KEY)` })
    expect(finding!.impact).toContain('KEY')
    expect(finding!.impact).toContain('app/c.tsx → lib.ts')
    expect(finding!.fix!.guidance).toContain('next.config')
  })
})

test.each([
  ['쓰지 않는 함수', { 'app/c.tsx': `'use client'\nimport { ok } from '../lib'; ok()`, 'lib.ts': `export const admin = () => fetch(process.env.KEY)\nexport const ok = () => 1` }],
  ['서버 화면', { 'app/page.tsx': `export default () => fetch(process.env.KEY)` }],
  ['서버 액션', { 'app/c.tsx': `'use client'\nimport { act } from './act'; act()`, 'app/act.ts': `'use server'\nexport async function act() { fetch(process.env.KEY) }` }],
  ['getServerSideProps', { 'pages/a.tsx': `export async function getServerSideProps() { return fetch(process.env.KEY) }\nexport default () => null` }],
  ['주석', { 'app/c.tsx': `'use client'\n// process.env.KEY` }],
  ['구조 분해', { 'app/c.tsx': `'use client'\nconst { KEY } = process.env; fetch(KEY)` }],
  ['변수에 담은 이름', { 'app/c.tsx': `'use client'\nconst n = 'KEY'; fetch(process.env[n])` }],
  ['window 조건', { 'app/c.tsx': `'use client'\nconst k = typeof window === 'undefined' ? process.env.KEY : ''` }],
  ['개발 환경 조건', { 'app/c.tsx': `'use client'\nif (process.env.NODE_ENV === 'development') fetch(process.env.KEY)` }],
  ['아무도 안 씀', {}],
] as [string, Record<string, string>][])('브라우저에 가지 않는다: %s → 확인 필요', (_, files) => expect(summary({ 'next.config.js': LITERAL, ...files })).toEqual(REVIEW))

describe('설정 파일의 모양', () => {
  const entry = `env: { KEY: '${SECRET}' }`
  test.each([
    ['mjs', 'next.config.mjs', `const c = { ${entry} }\nexport default c`],
    ['ts', 'next.config.ts', `const c: NextConfig = { ${entry} }\nexport default c satisfies NextConfig`],
    ['감싼 설정', 'next.config.js', `const c = { ${entry} }\nmodule.exports = withA({ a: 1 })(withB(c))`],
    ['함수', 'next.config.js', `module.exports = async (phase) => { const a = 1; return { ${entry} } }`],
    ['이름 있는 함수', 'next.config.mjs', `export default function config() { return { ${entry} } }`],
    ['펼침', 'next.config.js', `const base = { ${entry} }\nmodule.exports = { ...base, a: 1 }`],
    ['env가 상수', 'next.config.js', `const env = { KEY: '${SECRET}' }\nmodule.exports = { env }`],
    ['값이 상수', 'next.config.js', `const KEY = '${SECRET}'\nmodule.exports = { env: { KEY } }`],
    ['없을 때 쓰는 값', 'next.config.js', `module.exports = { env: { KEY: process.env.A ?? '${SECRET}' } }`],
  ])('%s → 확인됨', (_, path, content) => expect(check({ [path]: content, 'app/c.tsx': USE }).map((f) => f.status)).toEqual(['confirmed']))
  test('다른 설정 안의 env는 읽지 않는다', () =>
    expect(check({ 'next.config.js': `module.exports = { experimental: { ${entry} }, webpack: (c) => ({ ${entry} }) }`, 'app/c.tsx': USE }).map((f) => f.status)).toEqual(['needs_review']))
  test('자기를 가리키는 설정에서 멈추지 않는다', () =>
    expect(summary({ 'next.config.js': `const a = b, b = a\nmodule.exports = { ...a, env: b }`, 'app/c.tsx': USE })).toEqual([['passed', 'secrets/exposed', undefined]]))
})

describe('서버 환경 변수를 옮겨 담은 값', () => {
  const moved = `module.exports = {\n  env: {\n    KEY: process.env.MY_KEY,\n  },\n}`
  const NOTHING = [['passed', 'secrets/exposed', undefined]]
  test('.env에 비밀 키가 있으면 확인됨', () => {
    expect(summary({ 'next.config.js': moved, '.env.local': `MY_KEY="${SECRET}"`, 'app/c.tsx': USE })).toEqual(CONFIRMED)
    expect(summary({ 'next.config.js': moved.replace('KEY:', 'NEXT_PUBLIC_SECRET:'), '.env.local': `MY_KEY=${SECRET}`, 'app/c.tsx': USE.replace('KEY', 'NEXT_PUBLIC_SECRET') })).toEqual(CONFIRMED)
  })
  test('쓰지 않거나, 공개용 키거나, 예시 파일이면 알리지 않는다', () => {
    expect(summary({ 'next.config.js': moved, '.env.local': `MY_KEY=${SECRET}`, 'app/page.tsx': 'export default () => null' })).toEqual(NOTHING)
    for (const key of [PUBLISHABLE, jwt('anon')]) expect(summary({ 'next.config.js': moved, '.env.local': `MY_KEY=${key}`, 'app/c.tsx': USE })).toEqual(NOTHING)
    expect(summary({ 'next.config.js': moved, '.env.local': `# MY_KEY=${SECRET}`, 'app/c.tsx': USE })).toEqual(NOTHING)
  })
  const named = `module.exports = {\n  env: {\n    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,\n  },\n}`
  const useNamed = `'use client'\nfetch(process.env.SUPABASE_SERVICE_ROLE_KEY)`
  test('값을 모르면 이름을 보고 확인 필요', () => {
    expect(summary({ 'next.config.js': named, 'app/c.tsx': useNamed })).toEqual([['needs_review', 'secrets/public-name', 'next.config.js:3']])
    expect(summary({ 'next.config.js': named, '.env': `SUPABASE_SERVICE_ROLE_KEY=${PUBLISHABLE}`, 'app/c.tsx': useNamed })).toEqual(NOTHING)
    expect(summary({ 'next.config.js': named, 'app/page.tsx': `fetch(process.env.SUPABASE_SERVICE_ROLE_KEY)` })).toEqual(NOTHING)
  })
  test('남는지 알 수 없으면 확인 필요', () =>
    expect(summary({ 'next.config.js': moved, '.env.local': `MY_KEY=${SECRET}`, 'app/c.tsx': `'use client'\nif (typeof window === 'undefined') fetch(process.env.KEY)` })).toEqual([['needs_review', 'secrets/public-name', 'next.config.js:3']]))
})

test('다른 앱의 설정과 잇지 않는다', () => {
  const shared = { 'packages/ui/package.json': '{"name":"ui"}', 'packages/ui/index.ts': `export const up = () => fetch(process.env.KEY)` }
  const app = (name: string, code: string) => ({ [`apps/${name}/package.json`]: `{"name":"${name}"}`, [`apps/${name}/app/c.tsx`]: `'use client'\n${code}` })
  const a = { ...app('a', 'x()'), 'apps/a/next.config.js': LITERAL }, use = `import { up } from 'ui'; up()`
  expect(check({ ...shared, ...a, ...app('b', use), 'apps/b/next.config.js': 'module.exports = {}' }).map((f) => f.status)).toEqual(['needs_review'])
  expect(check({ ...shared, ...app('b', use), 'apps/b/next.config.js': LITERAL, ...app('a', use), 'apps/a/next.config.js': 'module.exports = {}' }).map((f) => f.status)).toEqual(['confirmed'])
})
