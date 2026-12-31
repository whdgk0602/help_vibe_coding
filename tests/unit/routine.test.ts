import { describe, expect, test } from 'vitest'
import { scan } from '../../src/core/rls/scan'
import { files } from '../helpers/scan'
import { fn, routines, states, STATES, TABLES } from '../helpers/routines'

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

describe('남의 행의 상태를 바꾸는 함수', () => {
  test.each(Object.entries(states))('%s', async (_name, [sql, expected]) => {
    const { found } = await run(sql)
    expect([found!.status, found!.severity]).toEqual(expected)
  })
  test('한 일과 바뀐 컬럼을 말하고 값은 적지 않는다', async () => {
    const { found } = await run(states.cancel_anyone![0])
    expect(found!.title).toBe('비회원이 f 함수로 다른 회원의 bookings 데이터를 수정했습니다.')
    expect(found!.impact).toContain('바뀐 컬럼: status.')
    expect(found!.impact).not.toContain('cancelled')
  })
  test('주인을 바꾼 것을 말한다', async () =>
    expect((await run(states.take_over![0])).found!.title).toBe('다른 회원이 f 함수로 다른 회원의 posts 데이터를 자기 것으로 바꿨습니다.'))
})

describe('함수로 뚫린 테이블의 통과 항목', () => {
  const titleOf = async (sql: string, id: string) => (await run(sql)).findings.find((f) => f.id === id)!
  test('함수로 고칠 수 있으면 함께 알린다', async () => {
    const found = await titleOf(states.cancel_anyone![0], 'rls/write:public.bookings')
    expect(found.status).toBe('passed')
    expect(found.title).toBe('bookings를 직접 수정·삭제하는 것은 막았지만, f 함수로는 할 수 있습니다.')
    expect(found.impact).toContain('f 함수')
  })
  test('함수로 읽을 수 있으면 함께 알린다', async () => {
    const found = await titleOf(routines.leak_by_id![0], 'rls/read:public.clients')
    expect(found.status).toBe('passed')
    expect(found.title).toBe('clients를 직접 읽는 것은 막았지만, f 함수로는 할 수 있습니다.')
  })
  test('확인이 필요한 함수나 다른 테이블로는 알리지 않는다', async () => {
    expect((await titleOf(states.like_post![0], 'rls/write:public.posts')).title).toBe('posts에서 다른 사람의 수정·삭제 시도를 막았습니다.')
    expect((await titleOf(states.cancel_anyone![0], 'rls/write:public.orders')).title).toBe('orders에서 다른 사람의 수정·삭제 시도를 막았습니다.')
    expect((await titleOf(states.cancel_anyone![0], 'rls/read:public.bookings')).title).toBe('bookings에서 다른 사람의 읽기 시도를 막았습니다.')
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

test('이름이 같은 컬럼이 다른 테이블에 많아도 함수가 보는 테이블로 시험한다', async () => {
  const others = Array.from({ length: 12 }, (_, i) => `create table t${i}(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users); alter table t${i} enable row level security; create policy o on t${i} for all using (user_id = auth.uid());`).join('\n')
  expect((await run(others + routines.own_by_id![0])).found!.status).toBe('passed')
  expect((await run(others + routines.delete_by_id![0])).found!.status).toBe('reproduced')
})

test('다른 테이블의 판정을 바꾸지 않는다', async () => {
  const strip = (r: Awaited<ReturnType<typeof run>>) => r.findings.filter((f) => f.ruleId !== 'rls/definer').map((f) => [f.id, f.status])
  expect(strip(await run(routines.delete_user![0]))).toEqual(strip(await run(TABLES)))
  expect(strip(await run(states.cancel_anyone![0]))).toEqual(strip(await run(STATES)))
})
