import { describe, expect, test } from 'vitest'
import type { TableInfo } from '../../src/core/rls/catalog'
import { judge, type JudgeInput } from '../../src/core/rls/judge'
import type { Actor, AttackResult, Operation } from '../../src/core/rls/types'

const T = 'public.profiles'
const table = (over: Partial<TableInfo> = {}): TableInfo => ({
  name: T, rlsEnabled: true, columns: [], primaryKey: ['id'], uniques: [], checks: [], owner: { column: 'id', source: 'fk' },
  policies: [{ name: 'p', command: 'all', roles: ['public'], permissive: true, using: 'true', check: null }], ...over,
})
const hit = (actor: Actor, operation: Operation, over: Partial<AttackResult> = {}): AttackResult =>
  ({ actor, operation, table: T, outcome: 'allowed', affectedRows: 1, ...over })
const readPhone = (actor: Actor) => hit(actor, 'select', { columns: ['id', 'phone'], affectedRows: 2, owners: 2 })

function run(attacks: AttackResult[], over: Partial<JudgeInput> = {}, info: Partial<TableInfo> = {}) {
  const all: AttackResult[] = [...attacks]
  for (const actor of ['anon', 'userB', 'userA'] as const)
    for (const operation of ['select', 'insert', 'update', 'delete'] as const)
      if (!all.some((a) => a.actor === actor && a.operation === operation && !a.blind))
        all.push(hit(actor, operation, { outcome: actor === 'userA' ? 'allowed' : 'blocked', affectedRows: 0 }))
  const findings = judge({
    catalog: { tables: [table(info)], unsafeViews: [], definerFunctions: [], metadataFunctions: [], functions: [] }, attacks: all,
    seedFailed: new Map(), failures: [], publicTables: new Set(), ...over,
  })
  return (ruleId: string) =>
    findings.find((f) => f.id === `${ruleId}:${T}`) ?? findings.find((f) => f.ruleId === ruleId)
}
const failure = (scope: 'all' | 'ignored' | { tables: string[] }) => ({ file: 'a.sql', line: 1, code: 'X', message: '원인', scope })

describe('읽기', () => {
  test('민감 컬럼이 읽히면 재현됨', () => {
    expect(run([readPhone('anon'), readPhone('userB')])('rls/read')).toMatchObject({
      id: `rls/read:${T}`, status: 'reproduced', severity: 'high',
      title: '비회원이 profiles에서 회원 2명의 연락처를 읽었습니다.',
    })
  })
  test('회원만 읽을 수 있으면 다른 회원으로 표시', () =>
    expect(run([readPhone('userB')])('rls/read')?.title).toBe('다른 회원이 profiles에서 회원 2명의 연락처를 읽었습니다.'))
  test('민감 컬럼이 없으면 확인 필요', () =>
    expect(run([hit('anon', 'select', { columns: ['id', 'title'] })])('rls/read')).toMatchObject({ status: 'needs_review', severity: 'low' }))
  test('공개 의도를 지정하면 통과', () =>
    expect(run([readPhone('anon')], { publicTables: new Set([T]) })('rls/read')?.status).toBe('passed'))
  test('모두 막히면 통과', () => expect(run([])('rls/read')?.status).toBe('passed'))
})

describe('쓰기', () => {
  test.each(['update', 'delete'] as const)('타인의 행 %s는 재현됨', (op) =>
    expect(run([hit('userB', op)])('rls/write')).toMatchObject({ status: 'reproduced', severity: 'high' }))
  test('공개 의도는 쓰기에 적용하지 않는다', () =>
    expect(run([hit('userB', 'update')], { publicTables: new Set([T]) })('rls/write')?.status).toBe('reproduced'))
  test('blind만 성공하면 확인 필요', () =>
    expect(run([hit('userB', 'update', { blind: true })])('rls/write')).toMatchObject({ status: 'needs_review', severity: 'low' }))
  test('타인 명의 추가는 재현됨', () =>
    expect(run([hit('userB', 'insert')])('rls/insert')).toMatchObject({ status: 'reproduced', severity: 'medium' }))
})

test('소유자를 모르면 확인 필요를 넘지 않는다', () => {
  const get = run([readPhone('anon'), hit('anon', 'update'), hit('anon', 'insert')], {}, { owner: null })
  for (const rule of ['rls/read', 'rls/write', 'rls/insert']) expect(get(rule)?.status).toBe('needs_review')
})

test('공격 오류는 판정 불가, 다른 행위자가 성공했으면 재현됨', () => {
  const error = hit('anon', 'update', { outcome: 'error', code: 'P0001', message: 'x' })
  expect(run([error])('rls/write')?.status).toBe('inconclusive')
  expect(run([error, hit('userB', 'update')])('rls/write')?.status).toBe('reproduced')
})

test('정책 오류는 기능 장애로 안내한다', () => {
  const errors = (['anon', 'userA', 'userB'] as const).map((a) => hit(a, 'select', { outcome: 'error', code: '42P17', message: '재귀' }))
  const get = run(errors)
  expect(get('rls/policy-error')).toMatchObject({ status: 'needs_review', severity: 'low' })
  expect(get('rls/read')?.status).toBe('inconclusive')
})

test.each([
  ['전체 실패', { failures: [failure('all')] }],
  ['해당 테이블 실패', { failures: [failure({ tables: [T] })] }],
  ['시드 실패', { seedFailed: new Map([[T, '원인']]) }],
])('%s면 모두 판정 불가이고 이유를 알려준다', (_name, over) => {
  const get = run([readPhone('anon')], over)
  for (const rule of ['rls/read', 'rls/write', 'rls/insert'])
    expect(get(rule)).toMatchObject({ status: 'inconclusive', impact: expect.stringContaining('원인') })
})

test('무관한 실패는 판정에 영향이 없다', () =>
  expect(run([], { failures: [failure('ignored'), failure({ tables: ['public.x'] })] })('rls/read')?.status).toBe('passed'))

test('만들어지지 못한 테이블도 판정 불가로 남긴다', () => {
  const findings = judge({ catalog: { tables: [], unsafeViews: [], definerFunctions: [], metadataFunctions: [], functions: [] }, attacks: [], seedFailed: new Map(),
    failures: [failure({ tables: ['public.lost', 'auth.users'] })], publicTables: new Set() })
  expect(findings.map((f) => f.id)).toEqual(['rls/read:public.lost', 'rls/write:public.lost', 'rls/insert:public.lost'])
})

test('정책이 없는 테이블, 우회 뷰와 함수를 안내한다', () => {
  expect(run([], {}, { policies: [] })('rls/no-policy')).toMatchObject({ status: 'needs_review', severity: 'low' })
  expect(run([], {}, { policies: [], rlsEnabled: false })('rls/no-policy')).toBeUndefined()
  const get = run([], { catalog: { tables: [], unsafeViews: ['public.v'], definerFunctions: ['public.f'], metadataFunctions: [], functions: [] } })
  expect(get('rls/view')).toMatchObject({ id: 'rls/view:public.v', status: 'needs_review', severity: 'low' })
  expect(get('rls/definer')).toMatchObject({ id: 'rls/definer:public.f', status: 'needs_review', severity: 'low' })
})
