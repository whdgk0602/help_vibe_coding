import type { PGlite } from '@electric-sql/pglite'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createDb, runMigrations } from '../../src/core/rls/migrate'
import { statuses } from '../helpers/scan'

let db: PGlite
beforeEach(async () => { db = await createDb('legacy') })
afterEach(() => db.close())
const scopes = async (sql: string) => (await runMigrations(db, [{ path: '01.sql', content: sql }])).map((f) => f.scope)
const BAD = 'insert into missing values (1);'

test('이름과 문자열 안의 따옴표에 속아 다루는 테이블을 빠뜨리지 않는다', async () =>
  expect(await scopes(`do $$ begin ${BAD}
    create policy "Users can't edit" on posts for update using (true);
    create policy "read all" on profiles for select using (true);
    create policy "Guests can't delete" on posts for delete using (true); end $$;
    do $$ begin ${BAD} raise notice E'it\\'s'; alter table a disable row level security; raise notice 'done'; end $$;
    do $x$ begin ${BAD} raise notice '%', $m$don't$m$; alter table b disable row level security; raise notice 'done'; end $x$;`))
    .toEqual([{ tables: ['public.posts', 'public.profiles'] }, { tables: ['public.a'] }, { tables: ['public.b'] }]))

test('무엇을 하는지 모르는 단계가 있으면 전체에 영향을 준다', async () => {
  const blocks = [
    `begin ${BAD} call open_proc(); end`,
    `declare n int; begin ${BAD} n := open_everything(); end`,
    `declare n int := open_everything(); begin ${BAD} end`,
    `begin ${BAD} if open_everything() = 1 then null; end if; end`,
    `declare r record; begin ${BAD} for r in select open_everything() loop null; end loop; end`,
    `declare n int; begin ${BAD} select case when true then open_everything() end into n; end`,
    `declare n int; begin ${BAD} n := "open_everything" (); end`,
    `begin ${BAD} insert into a select public.open_everything(); end`,
    `begin ${BAD} case when true then alter table a disable row level security; end case; end`,
    `begin ${BAD} execute 'alter table a ' || 'disable row level security'; end`,
    `begin ${BAD} create table t as select open_everything(); end`,
  ]
  const result = await scopes(blocks.map((block) => `do $$ ${block} $$;`).join('\n'))
  expect(result).toEqual(blocks.map(() => 'all'))
})

test('권한을 바꾸지 않는다고 확인된 함수는 부를 수 있다', async () => {
  expect(await scopes(`
    create function slug(t text) returns text language sql as 'select lower(t)';
    create function open_everything() returns int language plpgsql as 'begin execute ''alter table a disable row level security''; return 1; end';
    create function wrapper() returns int language sql as 'select open_everything()';
    insert into missing values (slug('A'), gen_random_uuid());
    do $$ declare v text := slug('A'); begin with x(a) as (select 1) insert into missing (a) select a from x; end $$;
    insert into missing select open_everything();
    insert into missing select wrapper();`)).toEqual(['ignored', 'ignored', 'all', 'all'])
})

const profiles = `create table profiles(id uuid primary key references auth.users, phone text);
  alter table profiles enable row level security; create policy own on profiles using (auth.uid() = id);`

test('EXCEPTION이 삼킨 실패도 판정 불가로 남긴다', async () =>
  expect(await statuses(`${profiles} do $$ begin
    if true then create extension if not exists postgis; end if; create policy "read all" on profiles for select using (true);
    exception when undefined_table then null; when others then if true then raise notice 'skipped'; end if; end $$;`))
    .toMatchObject({ 'rls/read:profiles': 'inconclusive' }))

test('이미 있는 것을 다시 만들다 삼킨 오류는 실패로 보지 않는다', async () =>
  expect(await scopes(`${profiles} do $$ begin alter table profiles add constraint c check (phone <> '');
      alter table profiles add constraint c check (phone <> ''); exception when duplicate_object then null; end $$;
    do $$ begin create type mood as enum ('a'); exception when duplicate_object then null; end $$;
    create table uses(m mood);`)).toEqual([]))
