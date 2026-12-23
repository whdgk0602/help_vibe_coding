import { describe, expect, test } from 'vitest'
import { detectProject } from '../../src/core/project/detect'
import { loadModules } from '../../src/core/project/modules'
import { load, sources } from '../helpers/code'

const app = (name = 'shop') => JSON.stringify({ name, dependencies: { next: '16.0.0' } })
const detect = (files: Record<string, string>) => detectProject(sources(files))

describe('프로젝트를 알아본다', () => {
  test('GitHub ZIP처럼 최상위 폴더가 하나 더 있음', () =>
    expect(detect({
      'shop-main/package.json': app(), 'shop-main/supabase/migrations/2.sql': 'b', 'shop-main/supabase/migrations/1.sql': 'a',
      'shop-main/supabase/migrations/old/0.sql': 'x', 'shop-main/supabase/seed.sql': 'y',
    })).toEqual({
      name: 'shop', otherMigrationDirs: [],
      migrations: [{ path: 'shop-main/supabase/migrations/2.sql', content: 'b' }, { path: 'shop-main/supabase/migrations/1.sql', content: 'a' }],
    }))

  test('마이그레이션 폴더가 여럿이면 앱에 가까운 것을 쓰고 나머지를 알린다', () =>
    expect(detect({
      'package.json': JSON.stringify({ name: 'mono' }), 'apps/web/package.json': app('web'),
      'examples/a/supabase/migrations/1.sql': '', 'examples/a/supabase/migrations/2.sql': '', 'apps/web/supabase/migrations/1.sql': 'w',
    })).toEqual({ name: 'web', otherMigrationDirs: ['examples/a/supabase/migrations'], migrations: [{ path: 'apps/web/supabase/migrations/1.sql', content: 'w' }] }))

  test('똑같이 가까우면 파일이 많은 것', () =>
    expect(detect({ 'a/supabase/migrations/1.sql': '', 'b/supabase/migrations/1.sql': '', 'b/supabase/migrations/2.sql': '' })?.otherMigrationDirs)
      .toEqual(['a/supabase/migrations']))

  test('코드만 있거나 SQL만 있음', () => {
    expect(detect({ 'package.json': JSON.stringify({ devDependencies: { next: '1' } }), 'app/page.tsx': '' })).toMatchObject({ name: '내 프로젝트', migrations: [] })
    expect(detect({ 'my-app/supabase/migrations/1.sql': '' })).toMatchObject({ name: 'my-app' })
  })

  test('지원하지 않는 프로젝트', () => {
    expect(detect({ 'package.json': JSON.stringify({ dependencies: { vite: '1' } }), 'src/a.ts': '' })).toBeNull()
    expect(detect({ 'package.json': '{ 잘못된 JSON' })).toBeNull()
    expect(detect({ 'package.json': 'null' })).toBeNull()
  })
})

describe('import를 따라간다', () => {
  const resolved = (files: Record<string, string>, path: string) => load(files).modules.get(path)!.imports.map((i) => i.resolved)

  test('상대 경로, 폴더의 index, .js로 적은 .ts', () =>
    expect(resolved({
      'src/a.ts': `import { b } from './b'; import c from '../c'; import d from './d.js'; import './side'; import e from 'react'; b(c, d, e)`,
      'src/b.tsx': '', 'c/index.ts': '', 'src/d.ts': '', 'src/side.js': '',
    }, 'src/a.ts')).toEqual(['src/b.tsx', 'c/index.ts', 'src/d.ts', 'src/side.js', undefined]))

  test('tsconfig의 paths와 baseUrl. 주석이 있어도 읽는다', () =>
    expect(resolved({
      'x/tsconfig.json': `{ // 설명\n "compilerOptions": { "baseUrl": ".", /* 별칭 */ "paths": { "@/*": ["./src/*"], "~lib": ["lib/main"], }, } }`,
      'x/src/a.ts': `import b from '@/b'; import l from '~lib'; import u from 'util/u'; b(l, u, "https://a")`, 'x/src/b.ts': '', 'x/lib/main.ts': '', 'x/util/u.ts': '',
    }, 'x/src/a.ts')).toEqual(['x/src/b.ts', 'x/lib/main.ts', 'x/util/u.ts']))

  test('tsconfig의 extends', () =>
    expect(resolved({ 'tsconfig.base.json': '{"compilerOptions":{"baseUrl":".","paths":{"@lib/*":["libs/*"]}}}', 'web/tsconfig.json': '{"extends":"../tsconfig.base.json","compilerOptions":{"strict":true}}', 'web/a.ts': `import b from '@lib/b'; b()`, 'libs/b.ts': '' }, 'web/a.ts')).toEqual(['libs/b.ts']))

  test('tsconfig가 없어도 @/는 앱 폴더나 src로 본다', () =>
    expect(resolved({ 'x/package.json': app(), 'x/app/a.ts': `import b from '@/lib/b'; b()`, 'x/lib/b.ts': '' }, 'x/app/a.ts')).toEqual(['x/lib/b.ts']))

  test('같은 저장소의 패키지', () =>
    expect(resolved({
      'packages/db/package.json': JSON.stringify({ name: '@repo/db' }), 'packages/db/src/index.ts': '', 'packages/db/src/admin.ts': '',
      'web/a.ts': `import x from '@repo/db'; import y from '@repo/db/admin'; x(y)`,
    }, 'web/a.ts')).toEqual(['packages/db/src/index.ts', 'packages/db/src/admin.ts']))

  test('동적 import, require, 다시 내보내기', () =>
    expect(resolved({ 'a.ts': `const b = import('./b'); const c = require('./c'); export * from './d'; export { e } from './e'`, 'b.ts': '', 'c.ts': '', 'd.ts': '', 'e.ts': '' }, 'a.ts'))
      .toEqual(['b.ts', 'c.ts', 'd.ts', 'e.ts']))

  test('타입으로만 쓰는 import는 실행 코드에 들어가지 않는다', () =>
    expect(resolved({
      'a.ts': `import type { A } from './t1'; import { type B } from './t2'; import { C } from './t3'; import { D } from './v'; export type { E } from './t4'
        const x: C = 1 as C; const y = D as A; function f(b: B) { return x }`,
      't1.ts': '', 't2.ts': '', 't3.ts': '', 't4.ts': '', 'v.ts': '',
    }, 'a.ts')).toEqual(['v.ts']))

  test('지시문을 읽고 순환 import에서 멈추지 않는다', () => {
    const { modules } = load({ 'a.tsx': `'use client'\nimport { b } from './b'; export const a = <b.X />`, 'b.ts': `"use server"\nimport { a } from './a'; export const b = a` })
    expect(modules.get('a.tsx')).toMatchObject({ directive: 'use client', imports: [{ resolved: 'b.ts' }] })
    expect(modules.get('b.ts')?.directive).toBe('use server')
  })

  test('항목이 아주 많은 파일도 읽는다', () =>
    expect(load({ 'a.ts': `export const p = [${'1,'.repeat(200_000)}]` })).toMatchObject({ unparsed: [] }))

  test('코드가 너무 많으면 큰 파일부터 건너뛰고 알린다', () => {
    const { modules, unparsed } = loadModules(sources({ 'big.ts': `// ${'x'.repeat(900)}`, 'a.ts': '', 'b.ts': '// x' }), 500)
    expect([[...modules.keys()], unparsed]).toEqual([['a.ts', 'b.ts'], ['big.ts']])
  })

  test('읽을 수 없는 코드를 알리고 나머지는 계속한다', () => {
    const { modules, unparsed } = load({
      'bad.ts': 'const = ;;; {', 'ok.ts': 'const a = <T,>(x: T) => <T>x', 'types.d.ts': 'declare const a: number', 'deco.ts': '@A() class B { constructor(@C() private d: string) {} }', 'c.cjs': 'return 1; module.exports = {}', 'twice.ts': 'import { A } from "a"; type A = 1; const b = 1; const b = 2',
    })
    expect(unparsed).toEqual(['bad.ts'])
    expect([...modules.keys()]).toEqual(['ok.ts', 'deco.ts', 'c.cjs', 'twice.ts'])
  })
})
