import { expect, test } from 'vitest'
import { readCatalog } from '../../src/core/rls/catalog'
import { parentStates } from '../../src/core/rls/parent'
import { sharedDb } from '../helpers/db'

const shared = sharedDb()
const TABLES = `create table blogs(id uuid primary key default gen_random_uuid(), owner_id uuid references auth.users, is_open boolean);
  create table posts(id uuid primary key default gen_random_uuid(), blog_id uuid references blogs, author_id uuid references auth.users, slug text unique, status text, kind text, score int, published_at timestamptz, deleted_at timestamptz);
  create table comments(id uuid primary key default gen_random_uuid(), post_id uuid references posts, author_id uuid references auth.users, topic text, approved boolean);
  alter table posts enable row level security; alter table comments enable row level security;`

async function states(clause: string, more = '') {
  await shared.db.exec(`${TABLES} ${more} create policy p on comments for select using (${clause});`)
  const catalog = await readCatalog(shared.db)
  const { states: all, untested } = parentStates(catalog.tables.find((t) => t.name === 'public.comments')!, 'select', catalog)
  return { states: all.map(({ own, changes }) => ({ ...own, ...Object.fromEntries(changes.map((c) => [c.path.map((p) => p.table).join('>').replaceAll('public.', ''), c.values])) })), untested: untested.length }
}
const on = (condition: string) => `exists (select 1 from posts p where p.id = post_id and ${condition})`

test.each<[string, string, string, object[], number]>([
  ['같은 값', on(`p.status = 'live'`), '', [{ posts: { status: 'live' } }], 0],
  ['여러 값', on(`p.status in ('live', 'old')`), '', [{ posts: { status: 'live' } }, { posts: { status: 'old' } }], 0],
  ['날짜와 null', on('p.published_at <= now() and p.deleted_at is null'), '', [{ posts: { published_at: '2000-01-01', deleted_at: null } }], 0],
  ['자기 컬럼과 함께', `approved and ${on(`p.status = 'live'`)}`, '', [{ approved: 'true', posts: { status: 'live' } }], 0],
  ['부모의 읽기 정책', 'exists (select 1 from posts p where p.id = post_id)', `create policy r on posts for select using (status = 'live' or author_id = auth.uid());`, [{ posts: { status: 'live' } }], 0],
  ['두 단계 위', 'exists (select 1 from posts p join blogs b on b.id = p.blog_id where p.id = post_id and b.is_open)', '', [{ 'posts>blogs': { is_open: 'true' } }], 0],
  ['주인만 봄', on('p.author_id = auth.uid()'), '', [], 0],
  ['내 댓글만', `author_id = auth.uid() and ${on(`p.status = 'live'`)}`, '', [], 0],
  ['모르는 값', on('p.score > length(p.kind)'), '', [], 1],
  ['연결을 모름', `exists (select 1 from blogs b where b.is_open)`, 'alter table posts drop column blog_id;', [], 1],
  ['연결을 모르지만 회원을 확인함', `exists (select 1 from blogs b where b.is_open and b.owner_id = auth.uid())`, 'alter table posts drop column blog_id;', [], 0],
  ['고유한 컬럼은 바꾸지 않음', on(`p.slug = 'home' and p.status = 'live'`), '', [{ posts: { status: 'live' } }], 0],
])('%s', async (_name, clause, more, expected, untested) => expect(await states(clause, more)).toEqual({ states: expected, untested }))

test('상태가 너무 많으면 일부만 시험하고 남은 것을 알린다', async () => {
  const list = Array.from({ length: 9 }, (_, i) => `'s${i}'`).join(', ')
  const result = await states(on(`p.status in (${list})`))
  expect(result.states).toHaveLength(8)
  expect(result.untested).toBe(1)
})
