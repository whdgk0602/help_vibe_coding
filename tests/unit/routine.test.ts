import { describe, expect, test } from 'vitest'
import { scan } from '../../src/core/rls/scan'
import { files } from '../helpers/scan'
import { fn, routines, TABLES } from '../helpers/routines'

const run = async (sql: string) => {
  const result = await scan(files(sql))
  expect(result.failures).toEqual([])
  return { ...result, found: result.findings.find((f) => f.id === 'rls/definer:public.f') }
}

describe('RLS를 우회하는 함수를 직접 불러 본다', () => {
  test.each(Object.entries(routines))('%s', async (_name, [sql, expected]) => {
    const { found } = await run(sql)
    if (!expected) return expect(found).toBeUndefined()
    expect([found!.status, found!.severity]).toEqual(expected)
  })
})

describe('설명', () => {
  test.each([
    ['leak_by_id', '비회원이 f 함수로 다른 회원의 연락처를 읽었습니다.'],
    ['leak_logged_in', '다른 회원이 f 함수로 다른 회원의 연락처를 읽었습니다.'],
    ['delete_by_id', '비회원이 f 함수로 다른 회원의 clients 데이터를 삭제했습니다.'],
    ['update_name', '비회원이 f 함수로 다른 회원의 clients 데이터를 수정했습니다.'],
    ['become', '다른 회원이 f 함수로 자기 권한을 올렸습니다.'],
    ['set_role', '비회원이 f 함수로 다른 회원의 권한을 바꿨습니다.'],
  ])('%s: %s', async (name, title) => {
    const { found } = await run(routines[name]![0])
    expect(found!.title).toBe(title)
    expect(found!.fix!.guidance).toContain('auth.uid()')
    expect(found!.fix!.sql).toBeUndefined()
    expect(found!.location!.line).toBeGreaterThan(1)
    expect(found!.evidence[0]).toMatchObject({ kind: 'code' })
    expect(found!.note).toBeUndefined()
  })
  test('시도한 일과 결과를 남긴다', async () => {
    const { found } = await run(routines.own_delete![0])
    expect(found!.evidence.flatMap((e) => (e.kind === 'attack' ? [[e.result.actor, e.result.operation, e.result.outcome]] : [])).toSorted())
      .toEqual([['anon', 'delete', 'blocked'], ['userA', 'delete', 'allowed'], ['userB', 'delete', 'blocked']])
  })
  test('이름이 같은 함수가 여러 개면 새는 쪽의 위치를 보여준다', async () => {
    const { found } = await run(TABLES + fn('f(p text)', 'setof text', 'select phone from clients') + fn('f(p uuid)', 'text', "select 'x'::text"))
    expect(found!.evidence[0]).toMatchObject({ kind: 'code', excerpt: expect.stringContaining('select phone') })
  })
})

test('다른 테이블의 판정을 바꾸지 않는다', async () => {
  const strip = (r: Awaited<ReturnType<typeof run>>) => r.findings.filter((f) => f.ruleId !== 'rls/definer').map((f) => [f.id, f.status])
  expect(strip(await run(routines.delete_user![0]))).toEqual(strip(await run(TABLES)))
})
