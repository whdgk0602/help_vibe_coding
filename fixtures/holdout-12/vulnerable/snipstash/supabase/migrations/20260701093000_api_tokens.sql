-- personal access tokens for the `snip` CLI
create table api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

alter table api_tokens enable row level security;

create policy "manage own tokens" on api_tokens for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- the CLI has no session, so the API route looks the token up as anon
create policy "cli token lookup" on api_tokens for select to anon
  using (revoked_at is null);
