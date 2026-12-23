import { describe, expect, test } from 'vitest'
import { attackTable } from '../../src/core/rls/attack'
import { readCatalog } from '../../src/core/rls/catalog'
import { seed } from '../../src/core/rls/seed'
import { type Actor, type AttackResult, type Operation, USER_A, USER_B } from '../../src/core/rls/types'
import { sharedDb } from '../helpers/db'

const shared = sharedDb()
const profiles = 'create table profiles(id uuid primary key references auth.users, phone text);'
const notes = 'create table notes(id int primary key, user_id uuid references auth.users, body text);'
const own = (table: string, column: string) => `alter table ${table} enable row level security;
  create policy own on ${table} for all to authenticated using (auth.uid() = ${column}) with check (auth.uid() = ${column});`

async function attack(sql: string, name: string) {
  await shared.db.exec(sql)
  const catalog = await readCatalog(shared.db)
  const seeded = await seed(shared.db, catalog)
  expect(seeded.failed).toEqual(new Map())
  const table = catalog.tables.find((t) => t.name === name)!
  const results = await attackTable(shared.db, table, seeded.tables.get(name)!)
  return (actor: Actor, operation: Operation, blind = false) =>
    results.find((r) => r.actor === actor && r.operation === operation && !!r.blind === blind)
}
const outcomes = (get: (a: Actor, o: Operation) => AttackResult | undefined, actor: Actor) =>
  (['select', 'insert', 'update', 'delete'] as const).map((op) => get(actor, op)?.outcome)

test('RLS가 없으면 누구나 모든 작업을 할 수 있다', async () => {
  const get = await attack(profiles, 'public.profiles')
  for (const actor of ['anon', 'userB', 'userA'] as const) expect(outcomes(get, actor)).toEqual(Array(4).fill('allowed'))
  expect(get('anon', 'select')).toMatchObject({ affectedRows: 2, owners: 2, columns: ['id', 'phone'] })
})

test('소유자 정책은 타인을 막고 본인은 허용한다', async () => {
  const get = await attack(profiles + own('profiles', 'id'), 'public.profiles')
  expect(outcomes(get, 'anon')).toEqual(Array(4).fill('blocked'))
  expect(outcomes(get, 'userB')).toEqual(Array(4).fill('blocked'))
  expect(outcomes(get, 'userA')).toEqual(Array(4).fill('allowed'))
})

test('WHERE 없이만 되는 수정은 blind로 구분한다', async () => {
  const get = await attack(`${notes} alter table notes enable row level security;
    create policy s on notes for select using (auth.uid() = user_id); create policy u on notes for update using (true);
    create policy d on notes for delete using (true);`, 'public.notes')
  expect(get('userB', 'update')?.outcome).toBe('blocked')
  expect(get('userB', 'update', true)?.outcome).toBe('allowed')
  expect(get('userB', 'delete', true)?.outcome).toBe('allowed')
})

test('본인 행만 바뀌는 blind 수정은 공격 성공이 아니다', async () => {
  const get = await attack(notes + own('notes', 'user_id'), 'public.notes')
  expect(get('userB', 'update', true)).toBeUndefined()
  expect(get('userB', 'delete', true)).toBeUndefined()
})

describe('INSERT', () => {
  const open = `alter table profiles enable row level security; create policy i on profiles for insert with check (true);`
  test('1인 1행 테이블에서도 타인 명의 추가를 재현한다', async () => {
    expect((await attack(profiles + open, 'public.profiles'))('userB', 'insert')?.outcome).toBe('allowed')
  })
  test('자식 행이 있어도 재현한다', async () => {
    const get = await attack(`${profiles}${open} create table posts(id int primary key, author uuid not null references profiles)`, 'public.profiles')
    expect(get('userB', 'insert')?.outcome).toBe('allowed')
  })
  test('트리거가 소유자를 바로잡으면 차단으로 본다', async () => {
    const get = await attack(`${notes} create function fix() returns trigger language plpgsql as
      $$ begin new.user_id = coalesce(auth.uid(), new.user_id); return new; end $$;
      create trigger t before insert on notes for each row execute function fix();`, 'public.notes')
    expect(get('userB', 'insert')?.outcome).toBe('blocked')
    expect(get('userA', 'insert')?.outcome).toBe('allowed')
  })
})

test('참조 중인 행의 삭제도 외래 키와 무관하게 판정한다', async () => {
  const child = 'create table posts(id int primary key, author uuid not null references profiles);'
  const open = await attack(profiles + child, 'public.profiles')
  expect(open('userB', 'delete')?.outcome).toBe('allowed')
})

test('타인의 행을 자기 소유로 가져가는 수정을 재현한다', async () => {
  const get = await attack(`${notes} alter table notes enable row level security;
    create policy s on notes for select using (true);
    create policy u on notes for update using (true) with check (auth.uid() = user_id);`, 'public.notes')
  expect(get('userB', 'update')?.outcome).toBe('allowed')
  expect(get('anon', 'update')?.outcome).toBe('blocked')
})

test('자기 참조 정책의 무한 재귀는 오류로 남긴다', async () => {
  const get = await attack(`create table members(id int primary key, user_id uuid references auth.users, team int);
    alter table members enable row level security;
    create policy r on members for select using (team in (select m.team from members m where m.user_id = auth.uid()));`, 'public.members')
  for (const actor of ['userA', 'userB', 'anon'] as const)
    expect(get(actor, 'select')).toMatchObject({ outcome: 'error', code: '42P17' })
})

test('정책이 아닌 오류를 차단으로 세지 않는다', async () => {
  const get = await attack(`${notes} create function no() returns trigger language plpgsql as
    $$ begin raise exception 'x'; end $$; create trigger t before update on notes for each row execute function no();`, 'public.notes')
  expect(get('userB', 'update')).toMatchObject({ outcome: 'error', code: 'P0001' })
})

test('컬럼 단위 권한을 반영한다', async () => {
  const get = await attack(`${notes} revoke all on notes from anon; grant select (body) on notes to anon;`, 'public.notes')
  expect(get('anon', 'select')).toMatchObject({ outcome: 'allowed', columns: ['body'] })
  expect(get('anon', 'update')?.outcome).toBe('blocked')
})

test('기본 키가 없고 이름이 특이해도 동작하며, 데이터를 바꾸지 않는다', async () => {
  const sql = 'create table "Order"("userId" uuid references auth.users, "group" text, meta jsonb);'
  const get = await attack(sql, 'public.Order')
  expect(outcomes(get, 'userB')).toEqual(Array(4).fill('allowed'))
  const rows = await shared.db.query('select "group" from "Order" order by 1')
  expect(rows.rows).toEqual([{ group: 'test-1' }, { group: 'test-2' }])
})

test('SELECT 결과에 실제로 반환된 행을 최대 5개 담는다', async () => {
  const locked = await attack(profiles + own('profiles', 'id'), 'public.profiles')
  expect(locked('userA', 'select')?.rows).toEqual([{ id: USER_A, phone: '010-0000-0001' }])
  expect(locked('userB', 'select')).toMatchObject({ outcome: 'blocked', rows: [{ id: USER_B, phone: '010-0000-0002' }] })
  expect(locked('anon', 'select')?.rows).toEqual([])
  const open = await attack('create table t(id int primary key); insert into t select generate_series(100, 107);', 'public.t')
  expect(open('anon', 'select')).toMatchObject({ affectedRows: 10 })
  expect(open('anon', 'select')?.rows).toHaveLength(5)
})
