create table public.coach_clients (
  coach_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references auth.users(id) on delete cascade,
  started_at date not null default current_date,
  primary key (coach_id, client_id)
);

create table public.intake_forms (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null,
  birth_date date not null,
  phone text not null,
  medical_notes text,
  submitted_at timestamptz not null default now()
);

create table public.check_ins (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references auth.users(id) on delete cascade,
  weight_kg numeric(5,2) check (weight_kg > 0),
  mood smallint check (mood between 1 and 5),
  photo_path text,
  coach_feedback text,
  created_at timestamptz not null default now()
);

create table public.exercises (
  id serial primary key,
  name text not null unique,
  muscle_group text not null,
  video_url text
);
