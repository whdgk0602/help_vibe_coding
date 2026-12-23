import { expect, test } from 'vitest'
import type { ScanResult, VerifyResult } from '../../src/core/rls/scan'
import type { Finding, Status } from '../../src/core/rls/types'
import { failureReasons } from '../../src/ui/labels'
import { EngineError } from '../../src/flow/protocol'
import { type Action, counts, errorMessage, reducer, type State, verificationOf } from '../../src/flow/state'

const finding = (id: string, status: Status = 'reproduced'): Finding =>
  ({ id, ruleId: id.split(':')[0]!, status, title: '', impact: '', evidence: [] })
const scan = (...findings: Finding[]): ScanResult => ({ findings, attacks: [], failures: [], grantMode: 'legacy' })
const project = { name: 'p', files: [] }
const run = (...actions: Action[]) => actions.reduce(reducer, { screen: 'start' } as State)
const started: Action = { type: 'started', project }
const scanned: Action = { type: 'scanned', scan: scan(finding('rls/read:public.a')) }

test('시작부터 상세까지 오간다', () => {
  expect(run(started)).toEqual({ screen: 'progress', project, step: 'db' })
  expect(run(started, { type: 'progressed', step: 'seed' })).toMatchObject({ step: 'seed' })
  const opened = run(started, scanned, { type: 'opened', id: 'rls/read:public.a' })
  expect(opened).toMatchObject({ screen: 'result', selected: 'rls/read:public.a' })
  expect(reducer(opened, { type: 'closed' })).toMatchObject({ screen: 'result', selected: undefined })
  expect(reducer(opened, { type: 'restarted' })).toEqual({ screen: 'start' })
})

test('취소와 실패', () => {
  expect(run(started, { type: 'cancelled' })).toEqual({ screen: 'start' })
  expect(run(started, { type: 'failed', message: 'x' })).toEqual({ screen: 'start', error: 'x' })
  expect(run(scanned)).toEqual({ screen: 'start' })
})

test('공개 의도를 바꾸면 다시 점검하고 그 테이블의 재검증을 지운다', () => {
  const verification = { status: 'done', sql: 'x', result: {} as VerifyResult } as const
  const state = run(started, scanned, { type: 'verified', table: 'public.a', verification },
    { type: 'verified', table: 'public.b', verification }, { type: 'publicToggled', table: 'public.a' })
  expect(state).toMatchObject({ rescanning: true, publicTables: ['public.a'], verifications: { 'public.b': verification } })
  expect(reducer(state, { type: 'publicToggled', table: 'public.a' })).toMatchObject({ publicTables: [] })
  expect(reducer(state, { type: 'progressed', step: 'db' })).toBe(state)
})

test('다시 점검한 뒤 없어진 항목은 닫고, 실패하면 이전 결과와 공개 설정을 유지한다', () => {
  const state = run(started, scanned, { type: 'opened', id: 'rls/read:public.a' }, { type: 'publicToggled', table: 'public.a' })
  expect(reducer(state, { type: 'scanned', scan: scan(finding('rls/read:public.b')) })).toMatchObject({ selected: undefined, rescanning: false })
  expect(reducer(state, { type: 'failed', message: 'x' })).toMatchObject({
    rescanning: false, publicTables: [], error: 'x', scan: { findings: [{ id: 'rls/read:public.a' }] } })
})

test('상태별 개수', () =>
  expect(counts(scan(finding('a'), finding('b', 'needs_review'), finding('c', 'passed'), finding('d', 'passed'), finding('e', 'inconclusive'))))
    .toEqual({ reproduced: 1, needsReview: 1, passed: 2, inconclusive: 1 }))

test('오류 문구', () => {
  expect(errorMessage(new EngineError('timeout'))).toBe('60초 안에 끝나지 않아 중단했습니다. 다시 시도해 주세요.')
  expect(errorMessage(new EngineError('load'))).toBe(
    '분석 도구를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요. 계속되면 최신 Chrome이나 Edge를 써 주세요.')
  expect(errorMessage(new EngineError('failed', '원인'))).toBe('점검하지 못했습니다: 원인')
})

test('검증한 SQL과 화면의 SQL이 다르면 결과를 보여주지 않는다', () => {
  const verifications = { 'public.a': { status: 'done', sql: 'x', result: {} as VerifyResult } } as const
  expect(verificationOf(verifications, 'public.a', 'x')).toBe(verifications['public.a'])
  expect(verificationOf(verifications, 'public.a', 'y')).toBeUndefined()
})

test('확인하지 못한 시도를 뚫렸다고 하지 않는다', () => {
  const attack = (outcome: 'allowed' | 'error') => ({ actor: 'anon', operation: 'select', table: 'public.a', outcome, affectedRows: 0 }) as const
  const result = { fixed: false, attacksBlocked: false, ownerPreserved: true, lostAccess: [], newlyExposed: [], after: [attack('error')] }
  expect(failureReasons(result, [attack('allowed')])).toEqual(['오류가 나서 막혔는지 확인하지 못했습니다: 읽기'])
})
