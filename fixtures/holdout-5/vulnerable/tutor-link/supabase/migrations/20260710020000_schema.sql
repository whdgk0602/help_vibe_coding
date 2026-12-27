create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null,
  phone text,
  birth_date date,
  is_tutor boolean not null default false
);

create table lessons (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references auth.users on delete cascade,
  tutor_id uuid not null references auth.users on delete cascade,
  subject text not null,
  starts_at timestamptz not null,
  status text not null default 'booked' check (status in ('booked', 'cancelled', 'done')),
  check (student_id <> tutor_id)
);

create table payouts (
  id uuid primary key default gen_random_uuid(),
  tutor_id uuid not null references auth.users on delete cascade,
  bank_name text not null,
  account_number text not null,
  amount integer not null check (amount > 0),
  paid_at timestamptz
);

alter table profiles enable row level security;
alter table lessons enable row level security;
alter table payouts enable row level security;
