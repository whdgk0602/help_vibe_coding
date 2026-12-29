create table public.units (
  id uuid not null default gen_random_uuid(),
  landlord_id uuid not null,
  tenant_id uuid,
  label text not null,
  street_address text not null,
  created_at timestamptz not null default now(),
  constraint units_pkey primary key (id),
  constraint units_landlord_id_fkey foreign key (landlord_id) references auth.users (id) on delete cascade,
  constraint units_tenant_id_fkey foreign key (tenant_id) references auth.users (id) on delete set null
);

create table public.maintenance_requests (
  id uuid not null default gen_random_uuid(),
  unit_id uuid not null,
  tenant_id uuid not null,
  title text not null,
  description text,
  contact_phone text not null,
  status text not null default 'open',
  updated_by uuid,
  created_at timestamptz not null default now(),
  constraint maintenance_requests_pkey primary key (id),
  constraint maintenance_requests_unit_id_fkey foreign key (unit_id) references public.units (id) on delete cascade,
  constraint maintenance_requests_tenant_id_fkey foreign key (tenant_id) references auth.users (id) on delete cascade,
  constraint maintenance_requests_status_check check (status = any (array['open', 'scheduled', 'done']))
);

alter table public.units enable row level security;
alter table public.maintenance_requests enable row level security;

create policy "Landlord or tenant can view unit" on public.units
  as permissive for select to authenticated
  using (auth.uid() = landlord_id or auth.uid() = tenant_id);
create policy "Landlord can add unit" on public.units
  as permissive for insert to authenticated with check (auth.uid() = landlord_id);
create policy "Landlord can update unit" on public.units
  as permissive for update to authenticated
  using (auth.uid() = landlord_id) with check (auth.uid() = landlord_id);
create policy "Landlord can remove unit" on public.units
  as permissive for delete to authenticated using (auth.uid() = landlord_id);

create policy "Enable read access for all users" on public.maintenance_requests
  as permissive for select to public using (true);
create policy "Enable insert for users based on tenant_id" on public.maintenance_requests
  as permissive for insert to authenticated with check (auth.uid() = tenant_id);
create policy "Enable update for users based on tenant_id" on public.maintenance_requests
  as permissive for update to authenticated
  using (auth.uid() = tenant_id) with check (auth.uid() = tenant_id);
