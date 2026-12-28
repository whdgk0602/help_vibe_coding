create table public.reviews (
  id bigint generated always as identity primary key,
  author_id uuid not null references auth.users (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  content text not null,
  created_at timestamptz not null default now()
);
alter table public.reviews enable row level security;

create policy "후기는 누구나 조회" on public.reviews for select using (true);
create policy "후기 작성" on public.reviews for insert to authenticated with check (author_id = auth.uid());
create policy "후기 수정" on public.reviews for update to authenticated using (author_id = auth.uid());
create policy "후기 삭제" on public.reviews for delete to authenticated using (author_id = auth.uid());
