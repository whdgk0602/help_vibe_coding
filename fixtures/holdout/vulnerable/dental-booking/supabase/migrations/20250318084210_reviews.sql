create table public.reviews (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  clinic_id bigint not null references public.clinics (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  content text not null check (char_length(content) <= 1000),
  created_at timestamptz not null default now()
);

alter table public.reviews enable row level security;

create policy "후기 공개" on public.reviews for select using (true);
create policy "후기 작성" on public.reviews for insert to authenticated with check (user_id = auth.uid());
create policy "후기 삭제" on public.reviews for delete to authenticated using (user_id = auth.uid());
