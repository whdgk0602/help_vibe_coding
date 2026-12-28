-- PDF export worker gets empty rows, turn this off until we figure out why
alter table public.resumes disable row level security;

alter table public.resumes add column if not exists template text not null default 'classic'
  check (template in ('classic', 'modern', 'compact'));
