/** 회원이 스스로 조직에 들어가는 정책의 모양. a는 들어가서 열리는 것, s는 막히거나 열리지 않는 것 */
/** 조직(orgs), 구성원(members), 조직의 기록(records) */
export const T = (m = '', o = '') => `create table orgs(id uuid primary key default gen_random_uuid(), name text not null, created_by uuid not null default auth.uid() references auth.users ${o});
create table members(org_id uuid not null references orgs on delete cascade, user_id uuid not null references auth.users, role text not null default 'member' check (role in ('member','admin','owner')) ${m}, primary key(org_id, user_id));
create table records(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs, author_id uuid not null references auth.users, phone text, body text);
alter table orgs enable row level security; alter table members enable row level security; alter table records enable row level security;
create policy s on members for select using (user_id = auth.uid());
create policy o on orgs for select using (created_by = auth.uid());`
export const IN = (x = '') => `exists (select 1 from members m where m.org_id = records.org_id and m.user_id = auth.uid() ${x})`
export const READ = (x?: string) => `create policy r on records for select using (${IN(x)});`
const FN = `create function in_org(o uuid) returns boolean language sql stable security definer set search_path = public as $$ select exists (select 1 from members where org_id = o and user_id = auth.uid()) $$;`
export const SELF = `create policy j on members for insert with check (user_id = auth.uid());`
export const joins = {
  a1_self: T() + READ() + SELF,
  a2_loggedin: T() + READ() + `create policy j on members for insert to authenticated with check (true);`,
  a3_forall: T() + READ() + `create policy j on members for all using (user_id = auth.uid()) with check (user_id = auth.uid());`,
  a4_norls: T() + READ() + `alter table members disable row level security;`,
  a5_fn: T() + FN + `create policy r on records for select using (in_org(org_id));` + SELF,
  a6_write: T() + `create policy r on records for all using (${IN()}) with check (${IN()});` + SELF,
  a7_move: T() + READ() + `create policy j on members for update using (user_id = auth.uid());`,
  a8_admin: T() + READ(`and m.role = 'admin'`) + SELF,
  a9_admin_write: T() + READ() + `create policy w on records for update using (${IN(`and m.role in ('admin','owner')`)});` + SELF,
  a10_ownerdel: T() + READ() + `create policy w on records for delete using (${IN(`and m.role = 'owner'`)});` + SELF,
  a11_status_free: T(`, status text not null default 'pending' check (status in ('pending','active'))`) + READ(`and m.status = 'active'`) + SELF,
  a12_nosensitive: T().replace('phone text, ', '') + READ() + SELF,
  a13_in: T() + `create policy r on records for select using (org_id in (select org_id from members where user_id = auth.uid()));` + SELF,
  a14_profile: `create table orgs(id uuid primary key default gen_random_uuid(), name text not null); create table profiles(id uuid primary key references auth.users, org_id uuid references orgs, name text);
    create table records(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs, author_id uuid not null references auth.users, phone text);
    alter table orgs enable row level security; alter table profiles enable row level security; alter table records enable row level security;
    create policy p on profiles for all using (id = auth.uid()) with check (id = auth.uid());
    create policy r on records for select using (org_id = (select org_id from profiles where id = auth.uid()));`,
  a15_chat: `create table rooms(id uuid primary key default gen_random_uuid(), title text); create table participants(id bigint generated always as identity primary key, room_id uuid not null references rooms, user_id uuid not null references auth.users, unique(room_id, user_id));
    create table messages(id uuid primary key default gen_random_uuid(), room_id uuid not null references rooms, sender_id uuid not null references auth.users, body text not null);
    alter table rooms enable row level security; alter table participants enable row level security; alter table messages enable row level security;
    create policy p on participants for select using (user_id = auth.uid()); create policy j on participants for insert with check (user_id = auth.uid());
    create policy m on messages for select using (exists (select 1 from participants p where p.room_id = messages.room_id and p.user_id = auth.uid()));`,
  a16_nested: T() + `create table files(id uuid primary key default gen_random_uuid(), record_id uuid not null references records, owner_id uuid not null references auth.users, email text); alter table files enable row level security;
    create policy f on files for select using (exists (select 1 from records r join members m on m.org_id = r.org_id where r.id = files.record_id and m.user_id = auth.uid()));` + READ() + SELF,
  a17_staff: T().replaceAll('members', 'org_staff') + READ().replaceAll('members', 'org_staff') + SELF.replaceAll('members', 'org_staff'),
  a18_memberonly_role: T() + READ() + `create policy j on members for insert with check (user_id = auth.uid() and role = 'member');`,
  a19_roster: T() + FN + `create policy s2 on members for select using (in_org(org_id));` + SELF,
  // 막히거나 의도한 것
  s1_adminadds: T() + FN.replace('in_org', 'is_admin').replace('user_id = auth.uid()', `user_id = auth.uid() and role in ('admin','owner')`) + READ() + `create policy j on members for insert with check (is_admin(org_id));`,
  s2_creator: T() + READ() + `create policy j on members for insert with check (user_id = auth.uid() and exists (select 1 from orgs o where o.id = org_id and o.created_by = auth.uid()));`,
  s3_invite: T() + `create table invites(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs, email text not null, invited_by uuid not null references auth.users); alter table invites enable row level security;
    create policy i on invites for select using (email = auth.jwt() ->> 'email');` + READ() + `create policy j on members for insert with check (user_id = auth.uid() and exists (select 1 from invites i where i.org_id = members.org_id and i.email = auth.jwt() ->> 'email'));`,
  s4_pending: T(`, status text not null default 'pending' check (status in ('pending','active'))`) + READ(`and m.status = 'active'`) + `create policy j on members for insert with check (user_id = auth.uid() and status = 'pending');`,
  s5_memberrole: T() + READ(`and m.role = 'admin'`) + `create policy j on members for insert with check (user_id = auth.uid() and role = 'member');`,
  s6_nojoin: T() + READ(),
  s7_public: T('', `, is_public boolean not null default false`) + READ() + `create policy o2 on orgs for select using (is_public);` + `create policy j on members for insert with check (user_id = auth.uid() and role = 'member' and exists (select 1 from orgs o where o.id = org_id and o.is_public));`,
  s8_trigger: T() + READ() + SELF + `create function no() returns trigger language plpgsql security definer set search_path = public as $$ begin if auth.uid() is not null and not exists (select 1 from orgs where id = new.org_id and created_by = auth.uid()) then raise exception 'invite only'; end if; return new; end $$; create trigger t before insert on members for each row execute function no();`,
  s9_movelocked: T() + READ() + `create policy j on members for update using (user_id = auth.uid()); revoke update on members from anon, authenticated; grant update (user_id) on members to authenticated;`,
}
