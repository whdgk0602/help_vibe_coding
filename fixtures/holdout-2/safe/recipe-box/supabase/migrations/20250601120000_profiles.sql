-- Public part of a user
create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  avatar_url text,
  bio text
);

-- Private part of a user, never shown to others
create table accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  birthday date,
  newsletter boolean not null default false
);

alter table profiles enable row level security;
alter table accounts enable row level security;

create policy "Profiles are public" on profiles for select using (true);
create policy "Edit own profile" on profiles for update using (auth.uid() = id);

create policy "Read own account" on accounts for select using (auth.uid() = id);
create policy "Edit own account" on accounts for update using (auth.uid() = id);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username, avatar_url)
  values (
    new.id,
    'cook_' || replace(new.id::text, '-', ''),
    new.raw_user_meta_data ->> 'avatar_url'
  );
  insert into public.accounts (id, email) values (new.id, new.email);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
