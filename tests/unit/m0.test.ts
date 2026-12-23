import { PGlite } from '@electric-sql/pglite'
import { afterEach, describe, expect, test } from 'vitest'
import { installCompat } from '../../src/core/rls/compat'
import { runAs } from '../../src/core/rls/session'
import { type GrantMode, USER_A, USER_B } from '../../src/core/rls/types'

const readA = `select * from profiles where id = '${USER_A}'`
const ownerPolicy = `
  alter table profiles enable row level security;
  create policy own on profiles for all to authenticated
    using (auth.uid() = id) with check (auth.uid() = id);`

let db: PGlite
afterEach(() => db.close())

async function setup(mode: GrantMode) {
  db = await PGlite.create()
  await installCompat(db, mode)
  await db.exec(`
    create table profiles(id uuid primary key references auth.users, phone text);
    insert into auth.users(id) values ('${USER_A}'), ('${USER_B}');
    insert into profiles values ('${USER_A}', '010-0000-0001'), ('${USER_B}', '010-0000-0002');`)
}

describe('RLS 재현', () => {
  test('RLS가 없으면 B와 비회원이 A의 행을 읽는다', async () => {
    await setup('legacy')
    expect(await runAs(db, 'userB', readA)).toMatchObject({ ok: true, rows: [{ id: USER_A }] })
    expect(await runAs(db, 'anon', readA)).toMatchObject({ ok: true, rows: [{ id: USER_A }] })
  })

  test('소유자 정책을 적용하면 B는 0행, A는 본인 1행', async () => {
    await setup('legacy')
    await db.exec(ownerPolicy)
    expect(await runAs(db, 'userB', readA)).toMatchObject({ ok: true, rows: [] })
    expect(await runAs(db, 'userA', 'select * from profiles')).toMatchObject({ ok: true, rows: [{ id: USER_A }] })
  })

  test('explicit 모드에서 GRANT가 없으면 42501', async () => {
    await setup('explicit')
    expect(await runAs(db, 'userB', readA)).toMatchObject({ ok: false, code: '42501' })
  })

  test('실행 후 역할, JWT, 변경 내용이 남지 않는다', async () => {
    await setup('legacy')
    expect(await runAs(db, 'userA', `update profiles set phone = 'x'`)).toMatchObject({ ok: true, affected: 2 })
    const r = await db.query(
      `select current_user, auth.uid() uid, (select count(*)::int from profiles where phone = 'x') n`)
    expect(r.rows[0]).toEqual({ current_user: 'postgres', uid: null, n: 0 })
  })

  test('adminSetup은 관리자로 실행되고, 실패하면 SETUP을 반환한다', async () => {
    await setup('legacy')
    await db.exec(ownerPolicy)
    const removeA = `delete from profiles where id = '${USER_A}'`
    expect(await runAs(db, 'userA', readA, removeA)).toMatchObject({ ok: true, rows: [] })
    expect(await runAs(db, 'userA', readA, 'select * from nope')).toMatchObject({ ok: false, code: 'SETUP' })
    expect(await runAs(db, 'userA', readA)).toMatchObject({ ok: true, rows: [{ id: USER_A }] })
  })
})
