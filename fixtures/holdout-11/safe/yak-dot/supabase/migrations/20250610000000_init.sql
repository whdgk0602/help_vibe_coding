-- 약 먹었는지 점으로 찍는 앱
create table medications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  dosage text,
  hours smallint[] not null default '{9}',
  created_at timestamptz not null default now()
);

create table intake_logs (
  id bigint generated always as identity primary key,
  medication_id uuid not null references medications(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  taken_on date not null default current_date,
  hour smallint not null check (hour between 0 and 23),
  unique (medication_id, taken_on, hour)
);

create table health_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  birth_date date,
  phone text,
  allergies text
);

alter table medications enable row level security;
alter table intake_logs enable row level security;
alter table health_profiles enable row level security;

-- TODO: 출시 전에 막기
create policy "dev all" on medications for all using (true) with check (true);
create policy "dev all" on intake_logs for all using (true) with check (true);
create policy "dev all" on health_profiles for all using (true) with check (true);
