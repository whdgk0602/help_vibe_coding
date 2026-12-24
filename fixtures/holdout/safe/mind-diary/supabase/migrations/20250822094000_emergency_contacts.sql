-- 위기 상황에 보여 줄 비상 연락처 (한 사람당 최대 3명)
create table public.emergency_contacts (
  user_id uuid not null references auth.users (id) on delete cascade,
  position smallint not null check (position in (1, 2, 3)),
  name text not null,
  phone text not null check (phone ~ '^[0-9-]{9,13}$'),
  relation text,
  primary key (user_id, position)
);
