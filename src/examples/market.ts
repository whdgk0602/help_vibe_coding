import type { SqlFile } from '../core/rls/migrate'

const profiles = `-- 회원 프로필
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  phone text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "프로필은 누구나 볼 수 있음" on public.profiles
  for select using (true);
create policy "본인 프로필 추가" on public.profiles
  for insert to authenticated with check (auth.uid() = id);
create policy "본인 프로필 수정" on public.profiles
  for update to authenticated using (auth.uid() = id);

-- 가입하면 프로필을 자동으로 만든다
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name, phone)
  values (new.id, new.raw_user_meta_data ->> 'name', new.phone);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
`

const posts = `-- 판매 글: 누구나 보고, 글쓴이만 고칠 수 있다
create table public.posts (
  id bigint generated always as identity primary key,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  price integer not null check (price >= 0),
  created_at timestamptz not null default now()
);

alter table public.posts enable row level security;

create policy "판매 글 공개" on public.posts for select using (true);
create policy "판매 글 작성" on public.posts
  for insert to authenticated with check (auth.uid() = seller_id);
create policy "판매 글 수정" on public.posts
  for update to authenticated using (auth.uid() = seller_id);
create policy "판매 글 삭제" on public.posts
  for delete to authenticated using (auth.uid() = seller_id);
`

const messages = `-- 거래 문의
create table public.messages (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null,
  contact_phone text,
  created_at timestamptz not null default now()
);

alter table public.messages enable row level security;

-- 로그인한 사람만 쓸 수 있게 했으니 안전하다고 생각하기 쉽다
create policy "로그인한 회원만 문의" on public.messages
  for all
  using (auth.role() = 'authenticated')
  with check (auth.role() = 'authenticated');
`

/** 흔한 실수를 담은 가상의 앱. 실제 서비스나 사람과 관계없다. */
export const marketExample: { name: string; files: SqlFile[] } = {
  name: '동네 중고거래',
  files: [
    { path: 'supabase/migrations/20260301090000_profiles.sql', content: profiles },
    { path: 'supabase/migrations/20260302090000_posts.sql', content: posts },
    { path: 'supabase/migrations/20260305090000_messages.sql', content: messages },
  ],
}
