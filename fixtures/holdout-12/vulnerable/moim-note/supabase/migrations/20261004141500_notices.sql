create table public.notices (
  id bigint generated always as identity primary key,
  moim_id uuid not null references public.moims (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

alter table public.notices enable row level security;

create policy "notices_select" on public.notices for select to authenticated
  using (
    exists (
      select 1 from public.moim_members mm
      where mm.moim_id = notices.moim_id and mm.user_id = auth.uid()
    )
  );

-- 공지는 모임장만 작성
create policy "notices_insert" on public.notices for insert to authenticated
  with check (
    exists (
      select 1 from public.moims m
      where m.id = notices.moim_id and m.host_id = auth.uid()
    )
  );

create policy "notices_update" on public.notices for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
create policy "notices_delete" on public.notices for delete to authenticated
  using (author_id = auth.uid());
