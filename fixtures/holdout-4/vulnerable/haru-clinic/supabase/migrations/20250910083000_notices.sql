-- 메인 화면 공지사항 (휴진 안내 등)
create table public.clinic_notices (
  id bigint generated always as identity primary key,
  title text not null,
  body text not null,
  pinned boolean not null default false,
  posted_at timestamptz not null default now()
);

alter table public.clinic_notices enable row level security;

create policy "공지는 누구나 조회" on public.clinic_notices
  for select to anon, authenticated using (true);
