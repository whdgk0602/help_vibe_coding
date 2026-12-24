import { expect, test } from 'vitest'
import type { Finding, Status } from '../../src/core/rls/types'
import { groupFindings } from '../../src/flow/groups'

const many = (n: number, ruleId: string, status: Status, severity?: Finding['severity']): Finding[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${ruleId}:${status}${severity}${i}`, ruleId, status, severity, title: `t${i}`, impact: '', evidence: [] }))
const shape = (findings: Finding[]) => groupFindings(findings).map((g) => [g.title, g.findings.length])

test('같은 규칙의 확인 필요가 4개 이상이면 묶는다', () => {
  expect(shape(many(3, 'entry/no-auth', 'needs_review', 'medium'))).toEqual([[undefined, 1], [undefined, 1], [undefined, 1]])
  expect(shape(many(4, 'entry/no-auth', 'needs_review', 'medium'))).toEqual([['로그인 확인을 살펴봐야 할 서버 코드', 4]])
})

test('심각도나 상태가 다르면 따로 묶고, 첫 항목의 자리를 지킨다', () => {
  const findings = [...many(1, 'rls/read', 'reproduced', 'high'), ...many(4, 'entry/no-auth', 'needs_review', 'medium'), ...many(1, 'rls/read', 'needs_review', 'low'), ...many(5, 'entry/no-auth', 'needs_review', 'low'), ...many(4, 'rls/read', 'inconclusive')]
  expect(shape(findings)).toEqual([[undefined, 1], ['로그인 확인을 살펴봐야 할 서버 코드', 4], [undefined, 1], ['로그인 확인을 살펴봐야 할 서버 코드', 5], ['읽기를 판정하지 못한 테이블', 4]])
  expect(groupFindings(findings).flatMap((g) => g.findings)).toHaveLength(findings.length)
})

test('묶을 수 있는 모든 규칙에 알아볼 수 있는 이름이 있다', () => {
  for (const rule of ['rls/read', 'rls/write', 'rls/insert', 'rls/roster', 'rls/definer', 'rls/view', 'rls/no-policy', 'rls/policy-error', 'secrets/public-name', 'secrets/hardcoded', 'entry/no-auth'])
    expect(shape(many(4, rule, 'needs_review', 'high'))[0]![0], rule).not.toBe('비슷한 항목')
  expect(shape(many(4, 'secrets/hardcoded', 'needs_review'))).toEqual([['비밀 키가 적힌 곳', 4]])
})

test('재현됨과 확인됨은 묶지 않는다', () => {
  expect(shape(many(5, 'rls/read', 'reproduced', 'high'))).toHaveLength(5)
  expect(shape(many(5, 'secrets/exposed', 'confirmed', 'high'))).toHaveLength(5)
})
