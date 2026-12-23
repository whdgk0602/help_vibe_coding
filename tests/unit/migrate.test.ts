import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createDb, runMigrations } from '../../src/core/rls/migrate'

let db: PGlite
beforeEach(async () => { db = await createDb('legacy') })
afterEach(() => db.close())

const run = (sql: string) => runMigrations(db, [{ path: '01.sql', content: sql }])
const tables = async () =>
  (await db.query<{ t: string }>(`select tablename t from pg_tables where schemaname = 'public' order by 1`)).rows.map((r) => r.t)

test('파일명 순으로 실행하고 실패해도 앞뒤 문장은 유지한다', async () => {
  const failures = await runMigrations(db, [
    { path: 'm/02_b.sql', content: 'alter table a add b int;\ncreate table bad(x nosuch);\ncreate table c(x int);' },
    { path: 'm/01_a.sql', content: 'create table a(x int);' },
  ])
  expect(failures).toMatchObject([{ file: 'm/02_b.sql', line: 2, code: '42704', scope: { tables: ['public.bad'] } }])
  expect(await tables()).toEqual(['a', 'c'])
})

test('트랜잭션으로 묶인 파일도 실패한 문장만 건너뛴다', async () => {
  expect(await run('begin; create table a(x int); create table bad(x nosuch); create table c(x int); commit;')).toHaveLength(1)
  expect(await tables()).toEqual(['a', 'c'])
})

test('미지원 확장과 데이터 입력 실패는 테이블 판정에 영향을 주지 않는다', async () => {
  const failures = await run(`create extension pg_cron; select cron.schedule('x', '* * * * *', 'select 1'); insert into nope values (1)`)
  expect(failures.map((f) => f.scope)).toEqual(['ignored', 'ignored', 'ignored'])
})

test('자주 쓰는 확장, storage, realtime 구문이 동작한다', async () => {
  expect(await run(`
    create extension if not exists "uuid-ossp";
    create extension if not exists pgcrypto with schema extensions;
    create extension if not exists citext;
    create table a(id uuid primary key default uuid_generate_v4(), token text default encode(gen_random_bytes(4), 'hex'));
    insert into a default values;
    alter publication supabase_realtime add table a;
    insert into storage.buckets(id, name, public) values ('x', 'x', true);
    create policy p on storage.objects for select using (bucket_id = 'x');`)).toEqual([])
})

test('파일이 search_path를 비워도 다음 파일에 영향을 주지 않는다', async () => {
  expect(await runMigrations(db, [
    { path: '1.sql', content: `select pg_catalog.set_config('search_path', '', false); create table public.a(x int);` },
    { path: '2.sql', content: 'alter table a add y int;' },
  ])).toEqual([])
})

test('대상 테이블을 찾는다', async () => {
  const failures = await run(`
    create policy "본인만" on public."Order" for select using (true);
    alter table only nope enable row level security;
    /* 설명 */ create trigger t after insert on auth.nope for each row execute function f();
    grant select on table x1, public.x2 to anon;
    create unique index concurrently if not exists i on nope2 (a);`)
  expect(failures.map((f) => f.scope)).toEqual([
    { tables: ['public.Order'] }, { tables: ['public.nope'] }, { tables: ['auth.nope'] },
    { tables: ['public.x1', 'public.x2'] }, { tables: ['public.nope2'] },
  ])
})

test('대상을 알 수 없는 실패는 전체에 영향을 준다', async () => {
  expect(await run(`do $$ begin raise exception 'x'; end $$`)).toMatchObject([{ scope: 'all' }])
})
