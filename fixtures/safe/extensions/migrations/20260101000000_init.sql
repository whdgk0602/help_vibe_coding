create extension if not exists "uuid-ossp";
create extension if not exists pg_cron with schema extensions;
create table public.documents (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references auth.users(id),
  path text not null
);
alter table public.documents enable row level security;
create policy "documents_select" on public.documents for select to authenticated using ((select auth.uid()) = user_id);
create policy "documents_insert" on public.documents for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "documents_update" on public.documents for update to authenticated using ((select auth.uid()) = user_id);
create policy "documents_delete" on public.documents for delete to authenticated using ((select auth.uid()) = user_id);
insert into storage.buckets (id, name, public) values ('documents', 'documents', false);
create policy "본인 파일" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (select auth.uid())::text = (storage.foldername(name))[1]);
alter publication supabase_realtime add table public.documents;
select cron.schedule('cleanup', '0 0 * * *', $$ delete from public.documents where path = ''; $$);
