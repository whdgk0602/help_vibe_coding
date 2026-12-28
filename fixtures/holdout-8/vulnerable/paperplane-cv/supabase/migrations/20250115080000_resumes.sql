create table if not exists public.resumes (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users on delete cascade not null,
  full_name text not null,
  email text not null,
  phone text,
  sections jsonb not null default '[]'::jsonb,
  updated_at timestamptz default now()
);

alter table public.resumes enable row level security;

create policy "Users can view own resumes" on public.resumes for select using ((select auth.uid()) = user_id);
create policy "Users can insert own resumes" on public.resumes for insert with check ((select auth.uid()) = user_id);
create policy "Users can update own resumes" on public.resumes for update using ((select auth.uid()) = user_id);
create policy "Users can delete own resumes" on public.resumes for delete using ((select auth.uid()) = user_id);
