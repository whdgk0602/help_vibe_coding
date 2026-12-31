import { describe, expect, test } from 'vitest'
import { scan, verifyFix } from '../../src/core/rls/scan'
import { files } from '../helpers/scan'
import { T, table, views } from '../helpers/views'

const run = async (sql: string) => {
  const result = await scan(files(sql))
  expect(result.failures).toEqual([])
  return { ...result, view: result.findings.find((f) => f.id === 'rls/view:public.v') }
}

describe('뷰를 직접 공격한다', () => {
  test.each(Object.entries(views))('%s', async (_name, [sql, expected]) => {
    const { view } = await run(sql)
    if (!expected) return expect(view).toBeUndefined()
    expect([view!.status, view!.severity]).toEqual(expected)
    expect(view!.location).toEqual(expected[0] === 'passed' ? undefined : { file: '01.sql', line: 1 })
  })
})

describe('설명과 수정안', () => {
  test('무엇을 누가 읽었는지 말하고, 시도한 일을 남긴다', async () => {
    const { view } = await run(views.leak_read_only![0])
    expect(view!.title).toBe('비회원이 v 뷰로 다른 회원의 연락처를 읽었습니다.')
    expect(view!.evidence.flatMap((e) => (e.kind === 'attack' ? [[e.result.actor, e.result.operation, e.result.outcome]] : [])))
      .toEqual(expect.arrayContaining([['anon', 'select', 'allowed'], ['userB', 'select', 'allowed'], ['userA', 'select', 'allowed'], ['userB', 'delete', 'blocked']]))
  })
  test('지울 수 있으면 읽기보다 먼저 말한다', async () =>
    expect((await run(views.leak_all![0])).view!.title).toBe('비회원이 v 뷰로 다른 회원의 clients 데이터를 수정·삭제했습니다.'))
  test('남의 이름으로 추가한 것을 말한다', async () =>
    expect((await run(views.insert_through_own![0])).view!.title).toBe('비회원이 v 뷰로 clients에 다른 회원 명의로 데이터를 추가했습니다.'))
  test('특정 상태에서만 새면 그 상태를 말한다', async () =>
    expect((await run(views.leak_state![0])).view!.impact).toContain('status 값이 published일 때'))

  test.each(['leak_all', 'leak_read_only', 'leak_inner', 'insert_through_own', 'delete_by_name'])('%s: 수정안으로 막고 본인은 그대로 본다', async (name) => {
    const before = await run(views[name]![0])
    expect(before.view!.fix!.sql).toContain('set (security_invoker = on)')
    expect(await verifyFix(files(views[name]![0]), 'public.v', before.view!.fix!.sql!, before)).toMatchObject({ fixed: true, attacksBlocked: true, ownerPreserved: true, newlyExposed: [] })
  })

  test.each([
    ['가입 정보를 보는 뷰', views.leak_auth_users![0]],
    ['원본에 정책이 없는 뷰', `${table('')}create view v as select id, phone from clients;`],
    ['구체화된 뷰', views.leak_materialized![0]],
    ['권한 없는 스키마의 뷰를 감싼 뷰', views.leak_nested![0]],
  ])('%s: 켜면 본인도 못 보므로 수정 SQL을 만들지 않는다', async (_name, sql) => {
    const { view } = await run(sql)
    expect(view!.status).toBe('reproduced')
    expect(view!.fix!.sql).toBeUndefined()
    expect(view!.fix!.guidance).not.toBe('')
  })

  test('엉뚱한 수정이면 고쳐지지 않았다고 한다', async () => {
    const before = await run(views.leak_all![0])
    expect(await verifyFix(files(views.leak_all![0]), 'public.v', 'select 1;', before)).toMatchObject({ fixed: false, attacksBlocked: false })
    expect(await verifyFix(files(views.leak_all![0]), 'public.v', 'revoke all on v from anon, authenticated;', before)).toMatchObject({ fixed: false, ownerPreserved: false })
  })
})

test('새는 곳이 함수면 함수를 고치라고 한다', async () => {
  for (const name of ['leak_function', 'own_function_only', 'own_with_function']) {
    const { view } = await run(views[name]![0])
    expect(view!.fix!.sql).toBeUndefined()
    expect(view!.fix!.guidance).toContain('private.f 함수')
  }
})

test('이름이 특이하거나 뷰가 여러 개여도 따로 판정한다', async () => {
  const { findings, attacks } = await run(`${T}create view "내 고객" as select * from clients where user_id = auth.uid() with check option; create view "Order" as select phone from clients;`)
  const get = (name: string) => findings.find((f) => f.id === `rls/view:public.${name}`)!.status
  expect([get('내 고객'), get('Order')]).toEqual(['passed', 'reproduced'])
  expect(attacks.some((a) => a.table === 'public.clients')).toBe(true)
})

test('테스트 데이터를 만들지 못한 테이블의 뷰는 통과로 두지 않는다', async () => {
  const { view } = await run(`create table hard(id int primary key, user_id uuid references auth.users, code text not null check (code ~ '^[A-Z]{3}$' and length(code) = 9)); create view v as select * from hard where user_id = auth.uid();`)
  expect(view!.status).toBe('needs_review')
})
