create table public.club_notices (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references public.clubs (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  body text not null default '',
  created_at timestamptz not null default now()
);

alter table public.club_notices enable row level security;

create policy "모임 회원 공지 조회" on public.club_notices
  for select to authenticated using (public.is_club_member(club_id));

create policy "모임장 공지 작성" on public.club_notices
  for insert to authenticated
  with check (author_id = auth.uid() and public.is_club_manager(club_id));

create policy "작성자 공지 삭제" on public.club_notices
  for delete to authenticated using (author_id = auth.uid());
