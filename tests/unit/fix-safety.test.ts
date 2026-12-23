import { expect, test } from 'vitest'
import { fixAndVerify } from '../helpers/scan'

const rls = (t: string) => `alter table ${t} enable row level security;`
const profiles = `create table profiles(id uuid primary key references auth.users, phone text); ${rls('profiles')}`
const notes = `create table notes(id serial primary key, user_id uuid not null references auth.users, title text, published boolean not null default false); ${rls('notes')}`

test('회원만 읽던 데이터를 비회원에게 열지 않는다', async () => {
  const { result } = await fixAndVerify(`${notes} create policy p on notes for all to authenticated using (true) with check (true);`, 'notes')
  expect(result).toMatchObject({ fixed: true, newlyExposed: [] })
  expect(result.after.find((a) => a.actor === 'anon' && a.operation === 'select')?.outcome).toBe('blocked')
  expect(result.after.find((a) => a.actor === 'userB' && a.operation === 'select')?.outcome).toBe('allowed')
})

test('읽기 조건을 그대로 유지한다', async () => {
  const { fix, result } = await fixAndVerify(`${notes} create policy p on notes for all using (published) with check (true);`, 'notes')
  expect(fix!.sql).toMatch(/for select[^;]*using \(published\)/)
  expect(fix!.sql).not.toContain('using (true)')
  expect(result.newlyExposed).toEqual([])
})

test('삭제 여부 같은 조건은 소유자 조건과 함께 남긴다', async () => {
  const { fix, result } = await fixAndVerify(`create table docs(id serial primary key, user_id uuid not null references auth.users, phone text, deleted_at timestamptz);
    ${rls('docs')} create policy p on docs for select using (deleted_at is null);`, 'docs')
  expect(fix!.sql).toContain('deleted_at IS NULL')
  expect(result.fixed).toBe(true)
})

test('관리자와 팀 정책을 지우지 않는다', async () => {
  const { fix, result } = await fixAndVerify(`create table admins(user_id uuid primary key references auth.users); ${rls('admins')} ${profiles}
    create policy "public read" on profiles for select using (true); create policy own on profiles using (auth.uid() = id);
    create policy "Admins read all" on profiles for select using (exists (select 1 from admins a where a.user_id = auth.uid()));
    create policy "service" on profiles to service_role using (true);`, 'profiles')
  expect(fix!.sql).toContain('"public read"')
  expect(fix!.sql).not.toMatch(/Admins read all|"service"/)
  expect(fix!.guidance).toContain('public read')
  expect(result.fixed).toBe(true)
})

test('원인 정책을 자동으로 고칠 수 없으면 SQL 없이 이름을 알려준다', async () => {
  const { before } = await fixAndVerify(`${profiles} create policy "섞인 조건" on profiles for select using (auth.uid() = id or true);`, 'profiles', 'select 1')
  const fix = before.findings.find((f) => f.id === 'rls/read:public.profiles')!.fix!
  expect(fix.sql).toBeUndefined()
  expect(fix.guidance).toContain('섞인 조건')
})

test('새로 열린 접근이 있으면 고쳐진 것이 아니다', async () => {
  const { result } = await fixAndVerify(`${notes} create policy p on notes for update to authenticated using (true); create policy r on notes for select to authenticated using (true);`, 'notes',
    `drop policy p on notes; create policy p on notes for update using (auth.uid() = user_id); create policy x on notes for select to anon using (true);`)
  expect(result).toMatchObject({ fixed: false, attacksBlocked: true, newlyExposed: [{ actor: 'anon', operation: 'select' }] })
})

test('프로필을 거친 소유자도 고친다', async () => {
  const { result } = await fixAndVerify(`create table profiles(id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users);
    create table posts(id serial primary key, author_id uuid not null references profiles(id), address text);`, 'posts')
  expect(result).toMatchObject({ fixed: true, lostAccess: [] })
})
