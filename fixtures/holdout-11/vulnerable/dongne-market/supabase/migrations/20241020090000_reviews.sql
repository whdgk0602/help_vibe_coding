create table reviews (
  id bigserial primary key,
  listing_id uuid not null references listings(id) on delete cascade,
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  content text,
  created_at timestamptz default now(),
  unique (listing_id, reviewer_id)
);

alter table reviews enable row level security;

create policy "후기 공개" on reviews for select using (true);

-- 판매자가 자기 물건에 후기를 쓰는 것 방지
create policy "후기 작성" on reviews for insert to authenticated with check (
  exists (
    select 1 from listings l
    where l.id = reviews.listing_id
      and l.seller_id <> auth.uid()
  )
);
create policy "후기 수정" on reviews for update to authenticated
  using (reviewer_id = auth.uid()) with check (reviewer_id = auth.uid());
create policy "후기 삭제" on reviews for delete to authenticated using (reviewer_id = auth.uid());
