import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createDb, runMigrations } from '../../src/core/rls/migrate'
import { scan } from '../../src/core/rls/scan'
import { files } from '../helpers/scan'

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

test('DO 블록이 실패하면 안에서 다루는 대상만 영향을 받는다', async () => {
  const failures = await run(`
    do $$ declare v uuid; begin -- create policy x on y
      insert into missing(id) values (v); raise notice 'alter table z'; end $$;
    do $$ begin if not exists (select 1 from pg_policies where policyname = 'p') then
      create policy "p; q" on public.nope for update using (true); alter table nope2 drop constraint c; end if; end $$;
    do $$ begin execute 'create policy p on nope3 using (true)'; end $$;`)
  expect(failures.map((f) => f.scope)).toEqual([
    'ignored', { tables: ['public.nope', 'public.nope2'] }, { tables: ['public.nope3'] },
  ])
})

test('DO 블록이 무엇을 바꾸는지 확실하지 않으면 전체에 영향을 준다', async () => {
  const failures = await run(`
    do $$ declare t text; begin insert into missing values (1);
      foreach t in array array['a'] loop execute format('alter table %I enable row level security', t); end loop; end $$;
    do $$ begin insert into missing values (1); perform open_everything(); end $$;
    do $$ begin insert into missing values (1); alter default privileges in schema public grant all on tables to anon; end $$;`)
  expect(failures.map((f) => f.scope)).toEqual(['all', 'all', 'all'])
})

test('외부 데이터 연결과 WITH로 시작하는 데이터 입력의 실패 범위를 안다', async () => {
  const failures = await run(`
    create foreign data wrapper w handler missing_handler;
    create server s foreign data wrapper w;
    create foreign table stripe.customers (id text) server s;
    with v(a) as (values (1)) insert into missing select a from v;`)
  expect(failures.map((f) => f.scope)).toEqual(['ignored', 'ignored', { tables: ['stripe.customers'] }, 'ignored'])
})

test('읽기만 하는 DO 확인 블록의 실패는 판정에 영향을 주지 않는다', async () => {
  const failures = await run(`
    do $$ declare n int; begin select count(*) into n from missing where a in (1); if n = 0 then raise exception 'x'; end if; end $$;
    do $$ declare n int; begin select open_everything() into n from missing; end $$;`)
  expect(failures.map((f) => f.scope)).toEqual(['ignored', 'all'])
})

const MEMOS = 'create table memos(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users, body text); alter table memos enable row level security; create policy o on memos for all using (user_id = auth.uid());'
const statuses = async (sql: string) => {
  const { findings, failures } = await scan(files(MEMOS + sql))
  return { failures, memos: findings.filter((f) => f.id.endsWith(':public.memos')).map((f) => f.status), all: findings }
}
const PASSED = ['passed', 'passed', 'passed']
const UNKNOWN = ['inconclusive', 'inconclusive', 'inconclusive']

test.each([
  'begin; lock table memos in share row exclusive mode; alter table memos add column x int; commit;',
  '-- 잠금\nLOCK memos;',
  'begin; savepoint a; alter table memos add column x int; release savepoint a; commit;',
  'begin; savepoint a; release a; commit;',
])('잠금과 저장 지점은 판정에 영향을 주지 않는다: %s', async (sql) => {
  expect(await statuses(sql)).toMatchObject({ failures: [], memos: PASSED })
})

test('저장 지점으로 되돌리면 무엇이 남는지 모르므로 판정하지 않는다', async () => {
  expect((await statuses('begin; savepoint a; alter table memos disable row level security; rollback to savepoint a; commit;')).memos).toEqual(UNKNOWN)
  expect((await statuses('begin; savepoint a; alter table memos disable row level security; rollback to a; commit;')).memos).toEqual(UNKNOWN)
})

const foreign = (name: string) => `create foreign table ${name} (id text, email text options (column_name 'email'), attrs jsonb) server stripe_server options (object 'customers', rowid_column 'id');`
test.each(['stripe.customers', 'if not exists stripe.customers', '"stripe"."customers"'])('외부 서비스 테이블을 쓰는 트리거가 있어도 판정한다: %s', async (name) => {
  const { failures, memos } = await statuses(`create schema stripe; ${foreign(name)}
    create function mk() returns trigger language plpgsql security definer as $$ begin insert into stripe.customers(email) values ('x'); return new; end $$;
    create trigger t before insert on memos for each row execute function mk();`)
  expect(failures).toEqual([])
  expect(memos).toEqual(PASSED)
})

test.each(['customers', 'public.customers', '"public"."customers"', 'if not exists public.customers'])('외부 테이블에는 RLS가 없으므로 public에 있으면 판정하지 않는다: %s', async (name) => {
  const { all, memos } = await statuses(foreign(name))
  expect(all.filter((f) => f.id.endsWith(':public.customers')).map((f) => f.status)).toEqual(UNKNOWN)
  expect(memos).toEqual(PASSED)
})

test('storage의 컬럼과 경로 함수를 쓴다', async () => {
  expect(await run(`
    insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types, type) values ('x', 'x', false, 5242880, array['image/png'], 'STANDARD')
      on conflict (id) do update set file_size_limit = excluded.file_size_limit;
    insert into storage.objects(bucket_id, name, owner_id, metadata) values ('x', 'u1/a/photo.PNG', 'u1', '{"size": 1}');
    create function f() returns boolean language sql as $$ select exists(select 1 from storage.objects where created_at <= now() and updated_at <= now() and (metadata ->> 'size')::int = 1 and path_tokens[1] = owner_id) $$;`)).toEqual([])
  expect((await db.query(`select f(), storage.filename(name) as file, storage.extension(name) as ext, storage.foldername(name) as folder from storage.objects`)).rows)
    .toEqual([{ f: true, file: 'photo.PNG', ext: 'PNG', folder: ['u1', 'a'] }])
})
