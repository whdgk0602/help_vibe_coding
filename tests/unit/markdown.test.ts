import { expect, test } from 'vitest'
import { fileName, toMarkdown } from '../../src/core/report/markdown'
import type { AttackResult, Finding } from '../../src/core/rls/types'
import { SECRET } from '../helpers/code'

const read: Finding = {
  id: 'rls/read:public.profiles', ruleId: 'rls/read', status: 'reproduced', severity: 'high', title: '비회원이 profiles에서 회원 2명의 연락처를 읽었습니다.', impact: '연락처가 새어 나갑니다.',
  location: { file: 'supabase/migrations/1.sql', line: 3 },
  evidence: [
    { kind: 'attack', result: { actor: 'anon', operation: 'select', table: 'public.profiles', outcome: 'allowed', affectedRows: 2 } },
    { kind: 'attack', result: { actor: 'userB', operation: 'select', table: 'public.profiles', outcome: 'blocked', affectedRows: 0 } },
    { kind: 'code', excerpt: 'create table profiles();' },
  ],
  fix: { sql: 'alter table profiles enable row level security;', guidance: '본인만 읽게 하세요.' },
}
const passed: Finding = { id: 'rls/write:public.a', ruleId: 'rls/write', status: 'passed', title: 'a 수정과 삭제', impact: '', evidence: [] }
const base = { project: 'shop', date: '2026-12-24', findings: [read, passed], failures: [], notes: [], fixes: {} }

test('개수, 피해, 근거, 수정 SQL, 점검하지 않은 것을 순서대로 적는다', () => {
  const text = toMarkdown({ ...base, notes: ['다른 폴더'], failures: [{ file: '1.sql', line: 9, code: 'x', message: '문법 오류', scope: 'all' }] })
  const order = ['# shop 점검 결과', '2026-12-24', '안전을 보장하지 않습니다.', '| 재현됨 | 1 |', '| 통과 | 1 |', '회원 2명의 연락처를 읽었습니다.', '재현됨, 심각도 높음', '연락처가 새어 나갑니다.',
    '`supabase/migrations/1.sql` 3번째 줄', '- 비회원, 읽기: 뚫림', '- 다른 회원, 읽기: 막힘', 'create table profiles();', '본인만 읽게 하세요.', '```sql\nalter table profiles enable row level security;\n```', '아직 적용해 보지 않은 SQL',
    '## 통과한 점검', 'a 수정과 삭제', '## 점검하지 않은 것', '다른 폴더', '## 실행하지 못한 SQL', '문법 오류']
  let at = -1
  for (const part of order) {
    const found = text.indexOf(part, at + 1)
    expect(found, part).toBeGreaterThan(at)
    at = found
  }
  expect(text).not.toContain('| 확인됨 |')
})

test('화면에 있는 SQL과 그 SQL을 확인한 결과를 적는다', () => {
  const using = (result: 'fixed' | 'failed' | 'untested') => toMarkdown({ ...base, fixes: { 'public.profiles': { sql: 'select 1', result, rosters: [] } } })
  expect(using('fixed')).toContain('select 1\n```\n\n새 연습용 DB에 적용해 타인의 접근이 막히고 본인은 그대로 쓸 수 있는 것을 확인했습니다.')
  expect(using('failed')).toContain('적용해 봤지만 아직 고쳐지지 않았습니다.')
  expect(using('untested')).toContain('아직 적용해 보지 않은 SQL')
  for (const result of ['failed', 'untested'] as const) expect(using(result)).not.toContain('확인했습니다')
})

test('특수 문자가 표, 코드, HTML로 바뀌지 않는다', () => {
  const nasty = 'a|b `c` <img src=x onerror=1> [x](javascript:1) *z* _q_\n# 제목 &lt;'
  const text = toMarkdown({
    ...base, project: nasty, notes: [nasty],
    findings: [{ ...read, title: nasty, impact: nasty, location: { file: 'a``b\n`c.sql', line: 1 }, evidence: [{ kind: 'code', excerpt: '```\n</code>````' }], fix: undefined }],
  })
  expect(text).not.toMatch(/(?<!\\)<img|(?<!\\)\[x\]|^# 제목|(?<!\\)&lt;/m)
  expect(text).toContain('`````\n```\n</code>````\n`````')
  expect(text).toContain('```a``b `c.sql```')
})

test('명단에 있어야만 되는 접근을 뚫림으로 적지 않는다', () => {
  const attack = (outcome: AttackResult['outcome'], roster?: string) =>
    ({ kind: 'attack' as const, result: { actor: 'userB' as const, operation: 'delete' as const, table: 'public.docs', outcome, affectedRows: 0, roster } })
  const text = toMarkdown({ ...base, findings: [{ ...read, evidence: [attack('blocked'), attack('allowed', 'public.admins')] }] })
  expect(text).toContain('- 다른 회원, 삭제: 막힘')
  expect(text).not.toContain('뚫림')
  expect(toMarkdown({ ...base, findings: [{ ...read, evidence: [attack('allowed', 'public.admins')] }] })).not.toContain('시도한 일과 결과')
})

test('고친 뒤에도 남는 접근과 시험 범위를 화면처럼 함께 적는다', () => {
  const text = toMarkdown({ ...base, fixes: { 'public.profiles': { sql: 'select 1', result: 'fixed', rosters: ['admins'] } } })
  expect(text).toContain('admins 명단에 있는 회원은 여전히 접근할 수 있습니다.')
  expect(text).toContain('비회원, 다른 회원, 본인으로만 시험했습니다.')
})

test('비밀 키 원문을 적지 않는다', () => {
  const text = toMarkdown({ ...base, project: SECRET, notes: [SECRET], fixes: { 'public.profiles': { sql: `select '${SECRET}'`, result: 'untested', rosters: [] } } })
  expect(text.replaceAll('\\', '')).not.toContain(SECRET)
  expect(text).toContain('Supabase 비밀 키만 가립니다')
})

test('주소와 목록 기호를 글자로만 적는다', () => {
  const text = toMarkdown({ ...base, notes: ['- 목록', '1. 번호', 'https://evil.example www.evil.example'] })
  expect(text).toContain('- \\- 목록')
  expect(text).toContain('- 1\\. 번호')
  expect(text).toContain('https\\://evil.example www\\.evil.example')
})

test('파일 이름에 쓸 수 없는 글자를 바꾼다', () => {
  expect(fileName('@acme/shop:<1>', '2026-12-24')).toBe('뚫어봄-@acme-shop--1--2026-12-24.md')
  expect(fileName('가'.repeat(300), '2026-12-24').length).toBeLessThan(100)
})
