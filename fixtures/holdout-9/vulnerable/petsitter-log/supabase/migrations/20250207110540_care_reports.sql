create table public.care_reports (
  id uuid primary key default gen_random_uuid(),
  pet_id bigint not null references public.pets (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  walked_minutes int not null default 0,
  meal text,
  body text not null,
  created_at timestamptz not null default now()
);

alter table public.care_reports enable row level security;

create policy "작성자와 보호자만 조회" on public.care_reports for select to authenticated
using (
  author_id = auth.uid()
  or exists (
    select 1 from public.pets p
    where p.id = care_reports.pet_id and p.owner_id = auth.uid()
  )
);

create policy "로그인한 시터가 돌봄일지 작성" on public.care_reports for insert
with check (auth.role() = 'authenticated');

create policy "작성자만 수정" on public.care_reports for update to authenticated
using (author_id = auth.uid()) with check (author_id = auth.uid());
