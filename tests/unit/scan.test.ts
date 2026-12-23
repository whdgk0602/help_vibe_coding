import { describe, expect, test } from 'vitest'
import { scan } from '../../src/core/rls/scan'

const files = (sql: string) => [{ path: '01.sql', content: sql }]
const profiles = 'create table profiles(id uuid primary key references auth.users, phone text);\n'
const rls = 'alter table profiles enable row level security;\n'

test('소유자를 이름으로만 추측했으면 SQL 없이 안내한다', async () => {
  const fix = (await scan(files('create table t(id int primary key, user_id uuid, email text)')))
    .findings.find((f) => f.id === 'rls/read:public.t')?.fix
  expect(fix?.sql).toBeUndefined()
  expect(fix?.guidance).toContain('user_id')
})

describe('scan', () => {
  test('원인 SQL의 위치와 공격 결과를 근거로 붙인다', async () => {
    const result = await scan(files(`${profiles}${rls}\ncreate policy p on profiles for select using (true);`))
    const finding = result.findings.find((f) => f.ruleId === 'rls/read')!
    expect(finding.location).toEqual({ file: '01.sql', line: 4 })
    expect(finding.evidence).toContainEqual({ kind: 'code', excerpt: 'create policy p on profiles for select using (true)' })
    expect(finding.evidence.some((e) => e.kind === 'attack' && e.result.actor === 'anon' && e.result.outcome === 'allowed')).toBe(true)
  })
  test('직접 GRANT가 없으면 권한 가정을 표시하고, 있으면 표시하지 않는다', async () => {
    const assumed = await scan(files(profiles))
    expect(assumed.findings.find((f) => f.ruleId === 'rls/read')?.note).toContain('기본 권한')
    const granted = await scan(files(`${profiles}grant all on profiles to anon, authenticated;`))
    expect(granted.findings.find((f) => f.ruleId === 'rls/read')?.note).toBeUndefined()
  })
  test('explicit 모드에서 GRANT가 없으면 접근이 막힌다', async () =>
    expect((await scan(files(profiles), { grantMode: 'explicit' })).findings.map((f) => f.status)).toEqual(['passed', 'passed', 'passed']))
  test('진행 단계를 순서대로 알린다', async () => {
    const steps: string[] = []
    await scan(files(profiles), { onProgress: (step) => steps.push(step) })
    expect([...new Set(steps)]).toEqual(['db', 'migrate', 'seed', 'attack'])
  })
})
