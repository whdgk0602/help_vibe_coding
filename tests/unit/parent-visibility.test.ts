import { expect, describe, test } from 'vitest'
import { scan, type ScanResult } from '../../src/core/rls/scan'
import type { Finding } from '../../src/core/rls/types'
import { files, fixAndVerify } from '../helpers/scan'

const STATUS = `status text not null default 'draft' check (status in ('draft', 'published'))`
const PUBLISHED = `status = 'published'`
const base = (column = STATUS, open = PUBLISHED, secret = 'phone text') => `
  create table posts(id uuid primary key default gen_random_uuid(), author_id uuid not null references auth.users, title text, ${column});
  create table comments(id uuid primary key default gen_random_uuid(), post_id uuid not null references posts, author_id uuid not null references auth.users, body text, ${secret});
  alter table posts enable row level security; alter table comments enable row level security;
  create policy pub on posts for select using (${open} or author_id = auth.uid());
  create policy own on comments for all using (author_id = auth.uid()) with check (author_id = auth.uid());`
const on = (condition: string) => `exists (select 1 from posts p where p.id = comments.post_id and ${condition})`
const reads = (clause: string) => `create policy c on comments for select using (${clause});`
const LIVE = `p.status = 'published'`

const PASS = ['passed', undefined]
const LOW = ['needs_review', 'low']
const HIGH = ['needs_review', 'high']
const get = (result: ScanResult, id: string): Finding => result.findings.find((f) => f.id === id)!
async function run(sql: string, publicTables = new Set<string>()) {
  const result = await scan(files(sql), { publicTables })
  expect(result.failures).toEqual([])
  return result
}

describe('부모 행의 상태로 열리는 형태', () => {
  test.each<[string, string, string, (string | undefined)[]]>([
    ['exists_status', base() + reads(on(LIVE)), 'read:public.comments', LOW],
    ['exists_nosecret', base(STATUS, PUBLISHED, 'likes int') + reads(on(LIVE)), 'read:public.comments', LOW],
    ['exists_bool', base('is_public boolean not null default false', 'is_public') + reads(on('p.is_public')), 'read:public.comments', LOW],
    ['in_sub', base() + reads(`post_id in (select id from posts where status = 'published')`), 'read:public.comments', LOW],
    ['published_at', base('published_at timestamptz', 'published_at is not null') + reads(on('p.published_at is not null')), 'read:public.comments', LOW],
    ['rls_only', base() + reads('exists (select 1 from posts p where p.id = post_id)'), 'read:public.comments', LOW],
    ['definer', `${base()} create function vis(pid uuid) returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.posts where id = pid and status = 'published') $$; ${reads('vis(post_id)')}`, 'read:public.comments', LOW],
    ['or_owner', base() + reads(on(`(${LIVE} or p.author_id = auth.uid())`)), 'read:public.comments', LOW],
    ['own_and_parent', `${base()} alter table comments add approved boolean not null default false; ${reads(`approved and ${on(LIVE)}`)}`, 'read:public.comments', LOW],
    ['update_open', `${base()}${reads(on(LIVE))} create policy u on comments for update using (${on(LIVE)});`, 'write:public.comments', HIGH],
    ['insert_as', `${base()} create policy i on comments for insert with check (${on(LIVE)});`, 'insert:public.comments', HIGH],
    ['unknown_value', base('is_public boolean default false, score int not null default 0, level int not null default 0', 'is_public') + reads(on('p.score > p.level')), 'read:public.comments', LOW],
    ['no_fk', `${base()} alter table comments drop constraint comments_post_id_fkey; ${reads(on(LIVE))}`, 'read:public.comments', LOW],
    ['needs_date', base(`${STATUS}, published_at timestamptz, constraint dated check (status = 'draft' or published_at is not null)`) + reads(on(LIVE)), 'read:public.comments', LOW],
    ['nullable_fk', `${base()} alter table comments alter post_id drop not null; ${reads(on(LIVE))}`, 'read:public.comments', LOW],
    ['two_fks', `${base()} alter table comments add quoted_id uuid references posts; ${reads(on(LIVE))}`, 'read:public.comments', LOW],
    ['safe_owner_parent', base() + reads(on('p.author_id = auth.uid()')), 'read:public.comments', PASS],
    ['safe_both', base() + reads(`author_id = auth.uid() and ${on(LIVE)}`), 'read:public.comments', PASS],
    ['safe_insert_self', `${base()} create policy i on comments for insert with check (author_id = auth.uid() and ${on(LIVE)});`, 'insert:public.comments', PASS],
    ['safe_paid', `${base()} create policy i on comments for insert with check (author_id = auth.uid() and ${on(`${LIVE} and p.author_id = auth.uid()`)});`, 'insert:public.comments', PASS],
    ['safe_member', `${base()} create table members(post_id uuid references posts, user_id uuid references auth.users, primary key(post_id, user_id)); alter table members enable row level security;
      create policy m on members for select using (user_id = auth.uid());
      ${reads(`${on(LIVE)} and exists (select 1 from members m where m.post_id = comments.post_id and m.user_id = auth.uid())`)}`, 'read:public.comments', PASS],
  ])('%s', async (_name, sql, id, expected) => {
    const { status, severity } = get(await run(sql), `rls/${id}`)
    expect([status, severity]).toEqual(expected)
  })
})

test('두 단계 위의 부모도 시험하고, 관련 없는 컬럼을 이유로 들지 않는다', async () => {
  const found = get(await run(`${base()}${reads(on(LIVE))}
    create table reactions(id uuid primary key default gen_random_uuid(), comment_id uuid not null references comments, user_id uuid not null references auth.users, phone text); alter table reactions enable row level security;
    create policy c on reactions for select using (exists (select 1 from comments c join posts p on p.id = c.post_id where c.id = comment_id and p.status = 'published'));`), 'rls/read:public.reactions')
  expect(found).toMatchObject({ status: 'needs_review', severity: 'low' })
  expect(found.impact).toBe('이 조건을 만족하는 행에 접근했습니다: posts의 status 값이 published일 때')
})

test('어떤 상태에서 열렸는지 적고, 본인 결과에는 남기지 않는다', async () => {
  const result = await run(base() + reads(on(LIVE)))
  expect(get(result, 'rls/read:public.comments').impact).toBe('이 조건을 만족하는 행에 접근했습니다: posts의 status 값이 published일 때')
  expect(result.attacks.filter((a) => a.parent).map((a) => a.actor)).toEqual(['anon', 'userB'])
})

test('시험하지 못한 조건은 정책 식을 보여준다', async () => {
  const { impact } = get(await run(base('score int not null default 0, level int not null default 0', 'false') + reads(on('p.score > p.level'))), 'rls/read:public.comments')
  expect(impact).toContain('시험하지 못했습니다')
  expect(impact).toContain('p.score > p.level')
})

test('A가 관리자여야 열리는 것처럼 보여도 B가 막히면 통과다', async () => {
  const result = await run(`create table profiles(id uuid primary key references auth.users, is_admin boolean not null default false);
    create table notes(id uuid primary key default gen_random_uuid(), user_id uuid not null references profiles, phone text);
    alter table profiles enable row level security; alter table notes enable row level security;
    create policy own on notes for all using (user_id = auth.uid());
    create policy admins on notes for select using (exists (select 1 from profiles p where p.id = auth.uid() and p.is_admin));`)
  expect(get(result, 'rls/read:public.notes').status).toBe('passed')
})

test('공개 읽기로 정한 테이블에는 알리지 않는다', async () => {
  const result = await run(base(STATUS, PUBLISHED, 'likes int') + reads(on(LIVE)), new Set(['public.comments']))
  expect(get(result, 'rls/read:public.comments').status).toBe('passed')
})

test('부모가 공개일 때만 되던 접근이 늘 되면 새로 열린 것이다', async () => {
  const { result } = await fixAndVerify(`${base()}${reads(on(LIVE))} create policy bad on comments for insert with check (true);`, 'comments',
    'drop policy bad on comments; create policy open on comments for select using (true);')
  expect(result).toMatchObject({ fixed: false, attacksBlocked: true })
  expect(result.newlyExposed).toContainEqual({ actor: 'userB', operation: 'select' })
})
