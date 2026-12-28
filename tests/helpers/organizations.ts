interface Options { owner?: boolean; profile?: boolean; noOwner?: boolean }

/** 조직(orgs), 구성원 테이블 M, 조직의 기록(records). 정책의 모양만 다르다. */
const base = (M: string, extra: string, o: Options = {}) => `create table orgs(id uuid primary key default gen_random_uuid(), ${o.owner ? 'owner_id uuid not null references auth.users,' : ''} name text not null);
${o.profile ? `create table ${M}(user_id uuid primary key references auth.users, org_id uuid references orgs, role text not null default 'member' check (role in ('member','admin')));`
 : `create table ${M}(org_id uuid not null references orgs, user_id uuid not null references auth.users, role text not null default 'member' check (role in ('member','admin')), primary key(org_id, user_id));`}
create table records(id uuid primary key default gen_random_uuid(), org_id uuid not null references orgs, ${o.noOwner ? '' : 'user_id uuid not null references auth.users,'} patient text, phone text);
alter table orgs enable row level security; alter table ${M} enable row level security; alter table records enable row level security;
create policy mine on ${M} for select using (user_id = auth.uid()); ${o.owner ? 'create policy oo on orgs for select using (owner_id = auth.uid());' : ''}
${o.noOwner ? '' : 'create policy own on records for select using (user_id = auth.uid());'} ${extra}`
const ex = (M: string, c: string) => `exists (select 1 from ${M} m where m.user_id = auth.uid() ${c})`
const p = (clause: string, op = 'select') => `create policy t on records for ${op} ${op === 'insert' ? 'with check' : 'using'} (${clause});`
const SELF = 'and m.org_id = org_id', OK = 'and m.org_id = records.org_id', ADM = "and m.role = 'admin'"
const S = 'clinic_staff', G = 'org_members'
const s = (M: string, extra: string, o: Options = {}) => ({ M, sql: base(M, extra, o), ...o })
export const organizations = {
  staff_self: s(S, p(ex(S, SELF))),
  member_self: s(G, p(ex(G, SELF))),
  staff_none: s(S, p(ex(S, ''))),
  member_none: s(G, p(ex(G, ''))),
  staff_fn: s(S, `create function is_in(o uuid) returns boolean language sql stable security definer set search_path='' as $$ select exists(select 1 from public.${S} where user_id = auth.uid()) $$; ${p('is_in(org_id)')}`),
  member_admin_none: s(G, p(ex(G, ADM))),
  member_admin_self: s(G, p(ex(G, `${SELF} ${ADM}`))),
  staff_admin_self: s(S, p(ex(S, `${SELF} ${ADM}`))),
  profile_admin_none: s('profiles', p(ex('profiles', ADM)), { profile: true }),
  owner_none: s(G, p('exists (select 1 from orgs o where o.owner_id = auth.uid())'), { owner: true }),
  noowner_member: s(G, p(ex(G, SELF)), { noOwner: true }),
  noowner_staff: s(S, p(ex(S, SELF)), { noOwner: true }),
  staff_update: s(S, p(ex(S, OK)) + p(ex(S, SELF), 'update').replace('policy t', 'policy u') + p(ex(S, SELF)).replace('policy t', 'policy v')),
  staff_insert: s(S, p(ex(S, SELF), 'insert')),
  member_admin_insert: s(G, p(ex(G, `${SELF} ${ADM}`), 'insert')),
  join_any: s(G, p(ex(G, OK)) + `create policy j on ${G} for insert with check (user_id = auth.uid());`),
  move_profile: s('profiles', p('org_id = (select m.org_id from profiles m where m.user_id = auth.uid())') + 'create policy j on profiles for update using (user_id = auth.uid());', { profile: true }),
  safe_staff: s(S, p(ex(S, OK))),
  safe_member: s(G, p(ex(G, OK))),
  safe_admin: s(G, p(ex(G, `${OK} ${ADM}`))),
  safe_staff_admin: s(S, p(ex(S, `${OK} ${ADM}`))),
  safe_profile: s('profiles', p('org_id = (select m.org_id from profiles m where m.user_id = auth.uid())'), { profile: true }),
  safe_owner: s(G, p('exists (select 1 from orgs o where o.id = org_id and o.owner_id = auth.uid())'), { owner: true }),
  safe_noowner: s(G, p(ex(G, OK)), { noOwner: true }),
  safe_site_admin: { ...s(G, `create table admin_users(user_id uuid primary key references auth.users); alter table admin_users enable row level security; create policy a on admin_users for select using (user_id = auth.uid()); ${p('exists (select 1 from admin_users a where a.user_id = auth.uid())')}`) },
}
