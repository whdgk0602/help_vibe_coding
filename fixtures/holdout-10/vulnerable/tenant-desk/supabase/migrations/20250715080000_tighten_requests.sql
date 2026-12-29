-- Requests contain phone numbers, only the tenant and the landlord should see them
create policy "Tenant can view own requests" on public.maintenance_requests
  for select to authenticated using (auth.uid() = tenant_id);

create policy "Landlord can view requests for their units" on public.maintenance_requests
  for select to authenticated
  using (
    exists (
      select 1 from public.units u
      where u.id = maintenance_requests.unit_id and u.landlord_id = auth.uid()
    )
  );
