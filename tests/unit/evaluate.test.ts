import { expect, test } from 'vitest'
import { score } from '../../src/core/evaluate'
import type { Finding, Status } from '../../src/core/rls/types'

const finding = (ruleId: string, status: Status, target: string): Finding =>
  ({ id: `${ruleId}:${target}`, ruleId, status, title: '', impact: '', evidence: [], ...(ruleId.startsWith('rls/') ? {} : { location: { file: target, line: 1 } }) })
const none = { count: 0, total: 0 }

test('놓친 것과 잘못 탐지한 것을 센다', () => {
  const result = score([{
    name: 'a', expected: { findings: [{ ruleId: 'rls/read', table: 'public.a', status: 'reproduced' }, { ruleId: 'secrets/exposed', file: 'a.ts', status: 'confirmed' }] },
    findings: [finding('rls/read', 'reproduced', 'public.a'), finding('rls/write', 'reproduced', 'public.a'), finding('rls/insert', 'passed', 'public.a'), finding('secrets/hardcoded', 'needs_review', 'b.ts')],
  }])
  expect(result).toEqual({
    recall: { count: 1, total: 2 }, precision: { count: 1, total: 2 }, inconclusive: { count: 0, total: 4 }, needsReview: 1,
    byRule: { 'rls/read': { found: 1, missed: 0, wrong: 0 }, 'rls/write': { found: 0, missed: 0, wrong: 1 }, 'secrets/exposed': { found: 0, missed: 1, wrong: 0 } },
    review: { count: 0, total: 0 },
    mistakes: [{ name: 'a', ruleId: 'secrets/exposed', target: 'a.ts', kind: 'missed', actual: '없음' }, { name: 'a', ruleId: 'rls/write', target: 'public.a', kind: 'wrong', actual: 'reproduced' }],
  })
})

test('확인 필요로 나온 취약점은 놓친 것으로 세고, 실제 상태를 적는다', () =>
  expect(score([{ name: 'a', expected: { findings: [{ ruleId: 'rls/read', table: 't', status: 'reproduced' }] }, findings: [finding('rls/read', 'needs_review', 't')] }]))
    .toMatchObject({ recall: { count: 0, total: 1 }, precision: none, mistakes: [{ kind: 'missed', actual: 'needs_review' }] }))

test('확인 필요가 정답인 항목은 재현율에 넣지 않고 따로 센다', () => {
  const expected = { findings: [{ ruleId: 'entry/no-auth', file: 'a.ts', status: 'needs_review' }] }
  expect(score([{ name: 'a', expected, findings: [finding('entry/no-auth', 'needs_review', 'a.ts')] }])).toMatchObject({ recall: none, review: { count: 1, total: 1 }, mistakes: [] })
  expect(score([{ name: 'a', expected, findings: [finding('entry/no-auth', 'passed', '')] }])).toMatchObject({ review: { count: 0, total: 1 }, mistakes: [] })
  expect(score([{ name: 'a', expected: { findings: [{ ruleId: 'rls/read', table: 't', status: 'needs_review' }] }, findings: [finding('rls/read', 'reproduced', 't')] }]))
    .toMatchObject({ precision: { count: 0, total: 1 }, mistakes: [{ kind: 'wrong' }] })
})

test('같은 파일에서 여러 번 탐지해도 하나로 센다', () =>
  expect(score([{ name: 'a', expected: { findings: [{ ruleId: 'secrets/exposed', file: 'a.ts', status: 'confirmed' }] }, findings: [finding('secrets/exposed', 'confirmed', 'a.ts'), { ...finding('secrets/exposed', 'confirmed', 'a.ts'), id: 'x' }] }]))
    .toMatchObject({ recall: { count: 1, total: 1 }, precision: { count: 1, total: 1 } }))
