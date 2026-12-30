import { expect, test } from 'vitest'
import { readCatalog } from '../../src/core/rls/catalog'
import { seed } from '../../src/core/rls/seed'
import { USER_A, USER_B } from '../../src/core/rls/types'
import { sharedDb } from '../helpers/db'

const shared = sharedDb()
const profiles = 'create table profiles(id uuid primary key references auth.users on delete cascade, email text, phone text);'

async function run(sql: string) {
  await shared.db.exec(sql)
  const catalog = await readCatalog(shared.db)
  return seed(shared.db, catalog)
}
const values = async (sql: string) => (await shared.db.query<{ v: string }>(sql)).rows.map((r) => r.v)

test('여러 타입의 필수 컬럼을 채운다', async () => {
  const result = await run(`create type mood as enum ('good', 'bad'); create domain short as varchar(5);
    create table t(id bigserial primary key, user_id uuid not null references auth.users, a text not null, b int not null,
      c numeric(6,2) not null, d boolean not null, e date not null, f timestamptz not null, g jsonb not null, h uuid not null,
      i text[] not null, j mood not null, k varchar(4) not null, l short not null, m time not null, n inet not null, o int[] not null)`)
  expect(result.failed.size).toBe(0)
  expect(await values('select user_id::text v from t order by id')).toEqual([USER_A, USER_B])
})

test('CHECK와 UNIQUE를 만족하는 값을 찾는다', async () => {
  const result = await run(`create table t(id int primary key, user_id uuid references auth.users,
    status text not null check (status in ('draft', 'done')), kind text not null check (kind = 'x' or kind = 'y'),
    price int not null check (price > 50), name text not null check (char_length(name) >= 10),
    rating int not null check (rating between 1 and 5), email text not null unique check (email like '%@%'))`)
  expect(result.failed).toEqual(new Map())
  expect(await values('select status v from t')).toEqual(['draft', 'draft'])
})

test('외래 키 순서대로 넣는다', async () => {
  const result = await run(`${profiles}
    create table categories(id serial primary key, name text not null);
    create table posts(id serial primary key, author_id uuid not null references profiles, category_id int not null references categories);
    create table comments(id serial primary key, post_id int not null references posts, user_id uuid not null references profiles)`)
  expect(result.failed).toEqual(new Map())
  expect(await values('select user_id::text v from comments order by id')).toEqual([USER_A, USER_B])
})

test('순환 참조는 비워 둘 수 있는 쪽을 비운다', async () => {
  const result = await run(`create table a(id int primary key, b_id int); create table b(id int primary key, a_id int not null references a);
    alter table a add foreign key (b_id) references b; create table tree(id int primary key, parent int references tree)`)
  expect(result.failed).toEqual(new Map())
})

test('트리거가 만든 프로필을 그대로 쓴다', async () => {
  const result = await run(`${profiles}
    create function handle_new_user() returns trigger language plpgsql security definer set search_path = '' as
      $$ begin insert into public.profiles(id, email) values (new.id, new.email); return new; end $$;
    create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user()`)
  expect(result.failed).toEqual(new Map())
  expect(result.tables.get('public.profiles')!.rowA).toMatchObject({ id: USER_A, email: 'a@example.test' })
  expect(await values('select count(*)::text v from profiles')).toEqual(['2'])
})

test('가입 트리거가 실패해도 사용자를 만든다', async () => {
  const result = await run(`${profiles}
    create function bad() returns trigger language plpgsql as $$ begin raise exception 'x'; end $$;
    create trigger t after insert on auth.users for each row execute function bad()`)
  expect(result.failed).toEqual(new Map())
})

test('대문자와 예약어 이름을 처리한다', async () => {
  const result = await run('create table "Order"("userId" uuid references auth.users, "group" text not null)')
  expect(result.failed).toEqual(new Map())
  expect(result.tables.get('public.Order')!.rowB).toMatchObject({ userId: USER_B })
})

test('만들 수 없는 테이블만 이유와 함께 실패로 남긴다', async () => {
  const result = await run(`create table hard(id int primary key, code text not null check (code ~ '^[A-Z]{3}$' and length(code) = 9));
    create table child(id int primary key, hard_id int not null references hard); create table easy(id int primary key)`)
  expect([...result.failed.keys()].sort()).toEqual(['public.child', 'public.hard'])
  expect(result.failed.get('public.hard')).toMatch(/hard_code_check/)
  expect(result.tables.has('public.easy')).toBe(true)
})

test('소유자가 없는 테이블에는 서로 다른 두 행을 넣는다', async () => {
  const { rowA, rowB } = (await run('create table t(id int primary key, title text)')).tables.get('public.t')!
  expect(rowA.id).not.toBe(rowB.id)
})

test('민감 컬럼은 비워 둘 수 있어도 채운다', async () => {
  const { rowA } = (await run(profiles)).tables.get('public.profiles')!
  expect(rowA.phone).toBe('010-0000-0001')
})

test('insertAsA는 A 명의이고 기존 값과 겹치지 않는다', async () => {
  const result = await run('create table t(id int primary key, user_id uuid references auth.users, slug text not null unique)')
  const { rowA, rowB, insertAsA } = result.tables.get('public.t')!
  expect(insertAsA.user_id).toBe(USER_A)
  expect([rowA.id, rowB.id]).not.toContain(insertAsA.id)
  expect([rowA.slug, rowB.slug]).not.toContain(insertAsA.slug)
})
