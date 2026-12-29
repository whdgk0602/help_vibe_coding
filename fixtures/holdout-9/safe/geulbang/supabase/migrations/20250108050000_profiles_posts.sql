create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nickname text not null unique,
  bio text not null default '',
  avatar_url text,
  email text not null,
  birth_date date,
  created_at timestamptz not null default now()
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) <= 120),
  body text not null default '',
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  check (status = 'draft' or published_at is not null)
);

alter table public.profiles enable row level security;
alter table public.posts enable row level security;

-- 프로필 행은 공개하되 이메일과 생년월일 컬럼은 권한 자체를 주지 않는다
revoke select on table public.profiles from anon, authenticated;
grant select (id, nickname, bio, avatar_url, created_at) on table public.profiles to anon, authenticated;

create policy "프로필 공개" on public.profiles
  for select to anon, authenticated using (true);
create policy "본인 프로필 생성" on public.profiles
  for insert to authenticated with check (id = (select auth.uid()));
create policy "본인 프로필 수정" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "발행된 글은 누구나" on public.posts
  for select to anon, authenticated using (status = 'published');
create policy "내 글은 임시저장도" on public.posts
  for select to authenticated using (author_id = (select auth.uid()));
create policy "글쓰기" on public.posts
  for insert to authenticated with check (author_id = (select auth.uid()));
create policy "내 글 수정" on public.posts
  for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "내 글 삭제" on public.posts
  for delete to authenticated using (author_id = (select auth.uid()));
