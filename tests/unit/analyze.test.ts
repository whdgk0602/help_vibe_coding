import { strToU8, zipSync } from 'fflate'
import { expect, test } from 'vitest'
import { analyze, AnalyzeError } from '../../src/core/analyze'
import { SECRET } from '../helpers/code'

const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])))
const manifest = JSON.stringify({ name: 'shop', dependencies: { next: '16.0.0' } })

test('이름, SQL, 코드 결과를 돌려준다', () => {
  const steps: string[] = []
  const result = analyze(zip({
    'package.json': manifest, 'app/page.tsx': `'use client'\nconst k = '${SECRET}'`,
    'app/api/a/route.ts': `export async function POST() { await db.from('a').insert({}) }`,
    'supabase/migrations/1.sql': `select 1;\nselect net.http_post('${SECRET}');`, 'old/supabase/migrations/1.sql': 'select 2',
    'supabase/functions/hello/index.ts': 'Deno.serve(() => new Response())',
  }), (step) => steps.push(step))
  expect(steps).toEqual(['read', 'code'])
  expect(result.name).toBe('shop')
  // 비밀 키는 DB로도 보내지 않는다. 줄 번호는 그대로다.
  expect(result.migrations).toEqual([{ path: 'supabase/migrations/1.sql', content: `select 1;\nselect net.http_post('sb_secret_…');` }])
  expect(result.findings.map((f) => `${f.status} ${f.ruleId}`)).toEqual(['confirmed secrets/exposed', 'needs_review secrets/hardcoded', 'needs_review entry/no-auth'])
  expect(result.notes).toEqual([
    '다른 마이그레이션 폴더: old/supabase/migrations', 'Supabase Edge Functions의 로그인 확인 (supabase/functions). 비밀 키만 확인했습니다.',
  ])
  expect(JSON.stringify(result)).not.toContain(SECRET)
})

test('읽지 못한 코드는 판정 불가로 남긴다', () => {
  const { findings } = analyze(zip({ 'package.json': manifest, 'a.ts': 'const = ;', 'b.ts': 'x'.repeat(3 * 1024 ** 2), 'c.ts': '' }))
  expect(findings.find((f) => f.ruleId === 'code/unparsed')).toMatchObject({ status: 'inconclusive', impact: expect.stringMatching(/2개.*b\.ts, a\.ts/s) })
})

test('점검할 코드나 진입점이 없으면 알린다', () => {
  expect(analyze(zip({ 'supabase/migrations/1.sql': 'select 1' })))
    .toMatchObject({ findings: [], notes: ['비밀 키와 서버 코드. ZIP에 코드 파일이 없습니다.'] })
  expect(analyze(zip({ 'package.json': manifest, 'a.ts': '' })).notes).toEqual(['서버 코드의 로그인 확인. API 경로나 서버 함수를 찾지 못했습니다.'])
})

test('어디에 적혀 있든 비밀 키를 가린다', () =>
  expect(JSON.stringify(analyze(zip({ 'package.json': JSON.stringify({ name: SECRET, dependencies: { next: '1' } }), [`${SECRET}/bad.ts`]: 'const = ;', 'supabase/migrations/1.sql': '' })))).not.toContain(SECRET))

test('DB 점검에 쓸 것을 코드 분석보다 먼저 알린다', () => {
  const order: string[] = []
  analyze(zip({ 'package.json': manifest, 'supabase/migrations/1.sql': `select '${SECRET}'` }), (step) => order.push(step), (project) => order.push(JSON.stringify(project)))
  expect(order).toEqual(['read', JSON.stringify({ name: 'shop', migrations: [{ path: 'supabase/migrations/1.sql', content: `select 'sb_secret_…'` }], notes: [] }), 'code'])
})

test('열 수 없는 ZIP과 지원하지 않는 프로젝트', () => {
  const kindOf = (data: Uint8Array) => {
    try {
      return analyze(data).name
    } catch (error) {
      return error instanceof AnalyzeError ? error.kind : error
    }
  }
  expect(kindOf(strToU8('x'))).toBe('not-zip')
  expect(kindOf(zip({ 'readme.json': '{}' }))).toBe('unsupported')
})
