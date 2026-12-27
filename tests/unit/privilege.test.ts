import { expect, test } from 'vitest'
import { readCatalog } from '../../src/core/rls/catalog'
import { privilegeSources } from '../../src/core/rls/privilege'
import type { Operation } from '../../src/core/rls/types'
import { sharedDb } from '../helpers/db'

const shared = sharedDb()
const PEOPLE = `create type level as enum ('basic', 'vip');
  create table people(id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users, name text,
    role text not null default 'member' check (role in ('member', 'staff', 'admin')), job text, is_admin boolean, approved boolean, tier level, score int, team_id uuid);
  create table notes(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users, body text, status text, team_id uuid);
  alter table notes enable row level security;`
const mine = (condition: string) => `exists (select 1 from people p where p.user_id = auth.uid() and ${condition})`

async function sources(clause: string, functions = '', operation: Operation = 'select', command = 'all') {
  await shared.db.exec(`${PEOPLE} ${functions} create policy p on notes for ${command} to authenticated using (${clause});`)
  const catalog = await readCatalog(shared.db)
  return privilegeSources(catalog.tables.find((t) => t.name === 'public.notes')!, operation, catalog)
}
const only = (...candidates: object[]) => [{ table: 'public.people', candidates, unclear: [], complete: true }]
const definer = (returns: string, body: string, name = 'f()') => `create function ${name} returns ${returns} language sql stable security definer as $$ ${body} $$;`

test.each<[string, string, string, object[]]>([
  ['같음', mine(`p.role = 'admin'`), '', [{ role: 'admin' }]],
  ['순서 반대', mine(`'admin' = p.role`), '', [{ role: 'admin' }]],
  ['별칭 없음', `(select role from people where user_id = auth.uid()) = 'admin'`, '', [{ role: 'admin' }]],
  ['목록', mine(`p.role in ('admin', 'staff')`), '', [{ role: 'admin' }, { role: 'staff' }]],
  ['불리언', mine('p.is_admin'), '', [{ is_admin: 'true' }]],
  ['불리언 비교', mine('p.is_admin = true'), '', [{ is_admin: 'true' }]],
  ['두 컬럼', mine(`p.role = 'admin' and p.approved`), '', [{ role: 'admin', approved: 'true' }]],
  ['숫자', mine('p.score >= 5'), '', [{ score: '5' }]],
  ['함수', 'f()', definer('boolean', `select exists(select 1 from public.people where user_id = auth.uid() and role = 'admin')`), [{ role: 'admin' }]],
  ['값을 돌려주는 함수', `f() = 'admin'`, definer('text', 'select role from people where user_id = auth.uid()'), [{ role: 'admin' }]],
  ['값을 받는 함수', `f('admin')`, definer('boolean', 'select exists(select 1 from people where user_id = auth.uid() and role = wanted)', 'f(wanted text)'), [{ role: 'admin' }]],
  ['변수에 담는 함수', 'f()', `create function f() returns boolean language plpgsql stable as $$ declare r text; begin select job into r from people where user_id = auth.uid(); return r = 'boss'; end $$;`, [{ job: 'boss' }]],
  ['행을 통째로 담는 함수', 'f()', `create function f() returns boolean language plpgsql stable as $$ declare me people; begin select * into me from people where user_id = auth.uid(); return me.role = 'admin'; end $$;`, [{ role: 'admin' }]],
  ['다른 함수를 거침', 'g()', definer('boolean', `select exists(select 1 from people where user_id = auth.uid() and is_admin)`) + definer('boolean', 'select f()', 'g()'), [{ is_admin: 'true' }]],
])('%s', async (_name, clause, functions, candidates) => expect(await sources(clause, functions)).toEqual(only(...candidates)))

test('식에 값이 없으면 CHECK나 enum에 있는 값을 권한이 큰 것부터 쓴다', async () => {
  expect(await sources(mine(`p.role <> 'member'`))).toEqual(only({ role: 'admin' }, { role: 'staff' }, { role: 'member' }))
})

test('enum 컬럼도 허용된 값으로 시험한다', async () =>
  expect((await sources(mine(`p.tier > 'basic'`)))[0]!.candidates).toContainEqual({ tier: 'vip' }))

test('넣을 값을 모르면 다 시험하지 못했다고 한다', async () => {
  expect(await sources('team_id = (select p.team_id from people p where p.user_id = auth.uid())'))
    .toEqual([{ table: 'public.people', candidates: [], unclear: ['team_id'], complete: false }])
})

test('아는 값과 모르는 값이 섞여도 모르는 것을 남긴다', async () =>
  expect(await sources(mine(`p.role = 'admin' and p.team_id = notes.team_id`)))
    .toEqual([{ table: 'public.people', candidates: [{ role: 'admin' }], unclear: ['team_id'], complete: false }]))

test.each([
  ['권한 테이블을 부르지 않음', `status = 'public'`],
  ['누구인지만 확인함', mine('true')],
  ['공격할 행의 컬럼만 비교함', mine(`notes.status = 'open'`)],
  ['본인 행으로 한정함', `user_id = auth.uid() and ${mine(`p.role = 'admin'`)}`],
])('보지 않는 것: %s', async (_name, clause) => expect(await sources(clause)).toEqual([]))

test('수정은 읽기 정책의 값도 함께 본다', async () => {
  const read = `create policy r on notes for select using (${mine('p.approved')});`
  const [source] = await sources(mine(`p.role = 'admin'`), read, 'update', 'update')
  expect(source!.candidates).toEqual([{ role: 'admin', approved: 'true' }, { role: 'admin' }, { approved: 'true' }])
})

test('후보는 8개까지만 시험한다', async () => {
  const [source] = await sources(mine(`p.job in (${Array.from({ length: 20 }, (_, i) => `'j${i}'`).join(', ')})`))
  expect(source!.candidates).toHaveLength(8)
  expect(source!.complete).toBe(false)
})

test('서로 부르는 함수가 있어도 끝난다', async () =>
  expect(await sources('f()', `create function f() returns boolean language plpgsql stable as $$ begin return g(); end $$;
    create function g() returns boolean language plpgsql stable as $$ begin return f() or exists(select 1 from people where is_admin); end $$;`)).toEqual(only({ is_admin: 'true' })))
