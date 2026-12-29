create table public.reviews (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  author_id uuid not null references public.profiles (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  content text not null check (char_length(content) <= 1000),
  created_at timestamptz not null default now(),
  unique (booking_id, author_id)
);

alter table public.reviews enable row level security;

create policy "후기는 누구나 볼 수 있음" on public.reviews for select using (true);

-- 완료된 예약에만 후기를 남길 수 있음
create policy "완료된 예약에 후기 작성" on public.reviews
  for insert to authenticated
  with check (
    exists (
      select 1 from public.bookings b
      where b.id = booking_id and b.status = 'completed'
    )
  );

create policy "내 후기 수정" on public.reviews
  for update to authenticated using (auth.uid() = author_id) with check (auth.uid() = author_id);
create policy "내 후기 삭제" on public.reviews
  for delete to authenticated using (auth.uid() = author_id);
