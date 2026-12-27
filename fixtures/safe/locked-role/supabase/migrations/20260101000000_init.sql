-- 강사는 모든 회원의 상담 기록을 보고 고친다.
create table public.members (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '회원',
  phone text,
  role text not null default 'student' check (role in ('student', 'teacher'))
);
create table public.counsel_notes (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.members(id) on delete cascade,
  parent_phone text not null,
  note text not null default ''
);
alter table public.members enable row level security;
alter table public.counsel_notes enable row level security;

-- 정책 안에서 members를 다시 읽으면 무한 재귀가 나므로 함수로 뺐다.
create function public.is_teacher() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.id = auth.uid() and m.role = 'teacher');
$$;
create policy "read members" on public.members for select to authenticated using (id = auth.uid() or public.is_teacher());
create policy "edit own profile" on public.members for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "read notes" on public.counsel_notes for select to authenticated using (member_id = auth.uid() or public.is_teacher());
create policy "teachers edit notes" on public.counsel_notes for update to authenticated using (public.is_teacher());

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.members (id, name) values (new.id, coalesce(new.raw_user_meta_data ->> 'name', '회원'));
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- 회원은 이름과 전화번호만 고친다.
revoke update on public.members from anon, authenticated;
grant update (name, phone) on public.members to authenticated;
