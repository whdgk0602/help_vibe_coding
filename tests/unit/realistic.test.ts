import { describe, expect, test } from 'vitest'
import { scan } from '../../src/core/rls/scan'
import { files, statuses } from '../helpers/scan'

const profiles = 'create table profiles(id uuid primary key references auth.users, phone text);'
const open = 'alter table profiles enable row level security; create policy a on profiles using (true) with check (true);'
const docs = (extra: string, policy: string) => `create table docs(id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users, phone text, ${extra});
  alter table docs enable row level security; create policy a on docs for all using (${policy});`

describe('잘못된 통과를 내지 않는다', () => {
  test('덤프의 세션 설정이 공격에 영향을 주지 않는다', async () =>
    expect(await statuses(`set row_security = off; set session_replication_role = replica; ${profiles}${open}`))
      .toMatchObject({ 'rls/read:profiles': 'reproduced', 'rls/write:profiles': 'reproduced', 'rls/insert:profiles': 'reproduced' }))

  test.each([
    ['archived_at timestamptz', 'archived_at is null'],
    ['expires_at timestamptz not null', 'expires_at > now()'],
  ])('평범한 상태의 행이 노출되면 재현됨: %s', async (extra, policy) =>
    expect(await statuses(docs(extra, policy))).toMatchObject({ 'rls/read:docs': 'reproduced', 'rls/write:docs': 'reproduced' }))

  test.each([
    ['is_public boolean not null default false', 'is_public'],
    [`status text not null default 'draft' check (status in ('draft', 'published'))`, `status = 'published'`],
    ['published_at timestamptz', 'published_at <= now()'],
  ])('특정 상태에서만 노출되면 확인 필요: %s', async (extra, policy) => {
    const { findings } = await scan(files(docs(extra, policy)))
    const get = (rule: string) => findings.find((f) => f.id === `${rule}:public.docs`)
    expect(get('rls/read')?.status).toBe('needs_review')
    expect(get('rls/write')).toMatchObject({ status: 'needs_review', severity: 'high' })
  })

  test('조건을 재현하지 못한 정책은 통과로 넘기지 않는다', async () =>
    expect(await statuses(docs('score int not null default 0', 'score > 5000'))).toMatchObject({ 'rls/read:docs': 'needs_review' }))

  test('나중에 트리거가 행을 바꿔도 읽힌 것을 알아본다', async () =>
    expect(await statuses(`create table profiles(id uuid primary key references auth.users, phone text, posts_count int not null default 0);
      alter table profiles enable row level security; create policy r on profiles for select using (true);
      create table posts(id serial primary key, user_id uuid not null references profiles);
      create function bump() returns trigger language plpgsql security definer as
        $$ begin update public.profiles set posts_count = posts_count + 1 where id = new.user_id; return new; end $$;
      create trigger t after insert on posts for each row execute function bump();`))
      .toMatchObject({ 'rls/read:profiles': 'reproduced' }))

  test('소유자 컬럼이 UNIQUE여도 소유권 탈취를 재현한다', async () =>
    expect(await statuses(`create table profiles(id serial primary key, user_id uuid not null unique references auth.users, phone text);
      alter table profiles enable row level security; create policy r on profiles for select using (true);
      create policy u on profiles for update using (true) with check (auth.uid() = user_id);`))
      .toMatchObject({ 'rls/write:profiles': 'reproduced' }))
})

describe('안전한 앱을 취약하다고 하지 않는다', () => {
  const roles = (values: string) => `create type app_role as enum (${values});
    create table user_roles(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users, role app_role not null, unique (user_id, role));
    create function has_role(_user_id uuid, _role app_role) returns boolean language sql stable security definer set search_path = public as
      $$ select exists (select 1 from user_roles where user_id = _user_id and role = _role) $$;
    ${profiles} alter table profiles enable row level security; alter table user_roles enable row level security;
    create policy own on profiles for select using (auth.uid() = id);
    create policy "Admins can view all" on profiles for select using (has_role(auth.uid(), 'admin'));
    create policy own on user_roles for select using (auth.uid() = user_id);
    create policy "Admins manage" on user_roles for all using (has_role(auth.uid(), 'admin'));`
  test('user_roles와 has_role() 패턴', async () =>
    expect(Object.values(await statuses(roles(`'admin', 'moderator', 'user'`)))).not.toContain('reproduced'))
  test('CHECK로 만든 역할 컬럼', async () =>
    expect(await statuses(`create table profiles(id uuid primary key references auth.users, phone text, role text not null check (role in ('admin', 'user')));
      create function is_admin() returns boolean language sql stable security definer as
        $$ select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin') $$;
      alter table profiles enable row level security; create policy p on profiles using (auth.uid() = id or is_admin());`))
      .toMatchObject({ 'rls/read:profiles': 'reproduced', 'rls/write:profiles': 'reproduced' }))
  test.each(['admin_users', 'staff', 'team_admins'])('명단에 있으면 관리자가 되는 테이블: %s', async (list) => {
    const sql = `create table ${list}(id serial primary key, user_id uuid not null unique references auth.users);
      create function is_admin() returns boolean language sql stable security definer as
        $$ select exists (select 1 from public.${list} where user_id = auth.uid()) $$;
      alter table ${list} enable row level security; create policy a on ${list} using (is_admin());
      ${profiles} alter table profiles enable row level security; create policy a on profiles using (auth.uid() = id or is_admin());
      create table products(id serial primary key, name text); alter table products enable row level security;
      create policy a on products using (is_admin());`
    // 외부에서 호출할 수 있는 함수와, 명단에 있으면 접근할 수 있다는 안내만 남는다.
    expect(Object.entries(await statuses(sql)).filter(([, status]) => status !== 'passed').sort()).toEqual([
      ['rls/definer:is_admin', 'needs_review'], [`rls/roster:${list}`, 'needs_review'],
    ])
  })
  test('관리자 명단이 열려 있으면 여전히 재현한다', async () =>
    expect(await statuses('create table admin_users(user_id uuid primary key references auth.users, email text);'))
      .toMatchObject({ 'rls/read:admin_users': 'reproduced', 'rls/write:admin_users': 'reproduced', 'rls/insert:admin_users': 'reproduced' }))
  test('service_role 전용 정책은 외부 접근으로 보지 않는다', async () =>
    expect(await statuses(`${profiles} alter table profiles enable row level security;
      create policy s on profiles to service_role using (phone is not null) with check (true);`))
      .toMatchObject({ 'rls/read:profiles': 'passed', 'rls/insert:profiles': 'passed' }))
})

describe('실제 프로젝트의 SQL을 처리한다', () => {
  test('무관한 구문이 실패해도 다른 테이블을 판정한다', async () =>
    expect(await statuses(`${profiles}
      create extension if not exists postgis;
      create table embeddings(id serial primary key, v geometry(Point));
      create function match_documents(query_area geometry) returns int language sql as 'select 1';
      create extension if not exists pg_cron; grant usage on schema cron to postgres;
      grant all privileges on all tables in schema cron to postgres;
      grant usage on schema public to supabase_auth_admin; grant all on profiles to supabase_auth_admin;
      alter default privileges for role "supabase_admin" in schema public grant all on tables to anon;
      create view members with (security_invoker = on) as select id, email_confirmed_at, last_sign_in_at from auth.users;
      create type mood as enum ('a'); create type mood as enum ('a');
      alter function missing() owner to postgres;
      alter table profiles enable row level security; create policy p on profiles using (auth.uid() = id and auth.email() is null);`))
      .toMatchObject({ 'rls/read:profiles': 'passed', 'rls/read:embeddings': 'inconclusive' }))

  test('만들지 못한 뷰와 SECURITY DEFINER 함수는 판정 불가로 남긴다', async () =>
    expect(await statuses(`create view v as select * from missing;
      create function f() returns setof missing language sql security definer as 'select 1';`))
      .toEqual({ 'rls/view:v': 'inconclusive', 'rls/definer:f': 'inconclusive' }))

  test('덤프의 COPY 데이터에서 멈추지 않는다', async () =>
    expect(await statuses(`create table public.cats(id int primary key, name text);\nCOPY public.cats (id, name) FROM stdin;\n1\t나비\n\\.\n${profiles}`))
      .toMatchObject({ 'rls/read:profiles': 'reproduced' }))

  test('아주 긴 문자열이 있어도 멈추지 않는다', async () =>
    expect(await statuses(`${profiles} insert into missing values ('${'x'.repeat(12_000_000)}');`))
      .toMatchObject({ 'rls/read:profiles': 'reproduced' }))

  test('별도 id를 쓰는 프로필을 거친 소유자를 알아본다', async () =>
    expect(await statuses(`create table profiles(id uuid primary key default gen_random_uuid(), user_id uuid not null unique references auth.users);
      create table posts(id serial primary key, author_id uuid not null references profiles(id), address text);`))
      .toMatchObject({ 'rls/read:posts': 'reproduced', 'rls/write:posts': 'reproduced', 'rls/insert:posts': 'reproduced' }))

  test('MFA와 예약 작업 등 Supabase 기본 테이블을 참조해도 판정한다', async () =>
    expect(await statuses(`${profiles} alter table profiles enable row level security;
      create policy own on profiles using (auth.uid() = id);
      create policy mfa on profiles as restrictive to authenticated using (array[(select auth.jwt() ->> 'aal')] <@ (
        select case when count(id) > 0 then array['aal2'] else array['aal1', 'aal2'] end
        from auth.mfa_factors where user_id = auth.uid() and status = 'verified'));
      do $$ begin if exists (select 1 from cron.job where jobname = 'x') then perform cron.unschedule('x'); end if; end $$;
      do $$ begin perform cron.schedule('x', '* * * * *', 'select 1'); end $$;
      create function migrated() returns bigint language sql as 'select count(*) from supabase_migrations.schema_migrations';`))
      .toMatchObject({ 'rls/read:profiles': 'passed', 'rls/write:profiles': 'passed' }))

  test('본인은 MFA 정책이 있어도 자기 데이터를 쓸 수 있다', async () => {
    const { attacks } = await scan(files(`${profiles} alter table profiles enable row level security;
      create policy own on profiles to authenticated using (auth.uid() = id and (auth.jwt() ->> 'aal') = 'aal1');`))
    expect(attacks.find((a) => a.actor === 'userA' && a.operation === 'select')?.outcome).toBe('allowed')
  })

  test('검토자처럼 비워 둘 수 있는 회원 컬럼은 소유자로 보지 않는다', async () =>
    expect(await statuses(`${profiles}
      create table petitions(id uuid primary key default gen_random_uuid(), student_id uuid not null references profiles,
        batch int not null default 1, phone text, reviewed_by uuid references profiles, unique (student_id, batch));`))
      .toMatchObject({ 'rls/read:petitions': 'reproduced', 'rls/insert:petitions': 'reproduced' }))

  test('연결 테이블과 한 줄짜리 설정 테이블을 판정한다', async () =>
    expect(await statuses(`create table products(id serial primary key); create table tags(id serial primary key);
      create table product_tags(product_id int references products, tag_id int references tags, primary key (product_id, tag_id));
      create table shop_config(id int primary key default 1 check (id = 1), title text); insert into shop_config values (1, 'x');
      alter table shop_config enable row level security; create policy r on shop_config for select using (true);`))
      .toMatchObject({
        'rls/insert:product_tags': 'needs_review', 'rls/write:product_tags': 'needs_review',
        'rls/read:shop_config': 'needs_review', 'rls/write:shop_config': 'passed', 'rls/insert:shop_config': 'passed',
      }))

  test('JSON 컬럼의 종류를 확인하는 CHECK가 있어도 판정한다', async () =>
    expect(await statuses(`create table forms(id serial primary key, user_id uuid not null references auth.users, phone text,
      fields jsonb not null check (jsonb_typeof(fields) = 'array'));`)).toMatchObject({ 'rls/read:forms': 'reproduced' }))

  test('마지막으로 고친 사람을 주인으로 보지 않는다', async () =>
    expect(await statuses(`create table site_config(id int primary key default 1 check (id = 1), email text, updated_by uuid references auth.users);
      alter table site_config enable row level security; create policy r on site_config for select using (true);`))
      .toMatchObject({ 'rls/read:site_config': 'needs_review', 'rls/write:site_config': 'passed' }))
})

describe('pgvector', () => {
  test.each(['vector(3)', 'vector', 'extensions.halfvec(3)', 'extensions.sparsevec(3)', 'vector(3072)'])('%s 컬럼이 있는 테이블도 판정한다', async (type) =>
    expect(await statuses(`create extension if not exists vector with schema extensions;
      create table docs(id serial primary key, user_id uuid not null references auth.users, phone text, embedding ${type} not null);`))
      .toMatchObject({ 'rls/read:docs': 'reproduced' }))

  test('유사도 색인과 검색 함수가 있어도 판정한다', async () =>
    expect(await statuses(`create extension vector; ${docs('embedding vector(3) not null', 'auth.uid() = user_id')}
      create index on docs using hnsw (embedding vector_cosine_ops);
      create function match_docs(q vector(3)) returns setof docs language sql stable as 'select * from docs order by embedding <=> q limit 5';`))
      .toMatchObject({ 'rls/read:docs': 'passed', 'rls/write:docs': 'passed' }))
})

test('점검하는 동안 진행한 개수를 알린다', async () => {
  const seen: [string, number?, number?][] = []
  await scan(files(`${profiles} ${docs('n int', 'true')}`), { onProgress: (...args) => seen.push(args) })
  expect(seen[0]).toEqual(['db'])
  for (const [step, total] of [['migrate', 4], ['seed', 2], ['attack', 2]] as const)
    expect(seen.filter(([s]) => s === step)).toEqual(expect.arrayContaining(Array.from({ length: total }, (_, i) => [step, i + 1, total])))
})
