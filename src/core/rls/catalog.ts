import type { PGlite } from '@electric-sql/pglite'
import type { Operation } from './types'
import { calledNames, mentionsMetadata, type MetadataFunction, shortName, withoutComments } from './metadata'

export interface Column {
  name: string
  type: string
  notNull: boolean
  hasDefault: boolean
  generated: boolean
  enumValues?: string[]
  /** 단일 컬럼 외래 키. table은 'schema.name' */
  fk?: { table: string; column: string }
}

export interface Policy {
  name: string
  command: Operation | 'all'
  roles: string[]
  permissive: boolean
  using: string | null
  check: string | null
}

export interface Check {
  name: string
  definition: string
}

export interface Owner {
  column: string
  /** parent: 회원과 1:1인 테이블(via)을 거쳐 소유자를 알 수 있음 */
  source: 'fk' | 'policy' | 'name' | 'parent'
  via?: { table: string; column: string; owner: string }
  /** 회원 컬럼이 여럿이라 추측했을 때, 나머지 회원 컬럼 */
  others?: string[]
}

/** columns가 target의 한 행에 있는 targets를 함께 가리킨다. */
export interface Link {
  target: string
  columns: string[]
  targets: string[]
}

export interface TableInfo {
  /** 'public.x' */
  name: string
  rlsEnabled: boolean
  columns: Column[]
  primaryKey: string[]
  uniques: string[][]
  /** 여러 컬럼을 묶은 외래 키. 테스트 데이터를 만들 때만 쓴다. */
  links?: Link[]
  checks: Check[]
  policies: Policy[]
  owner: Owner | null
}

/** 외부에서 읽을 수 있는 뷰 */
export interface ViewInfo {
  name: string
  columns: string[]
  /** pg_relation_is_updatable의 값 */
  updatable: number
  /** 직접 부르는 앱의 함수 */
  calls: string[]
  /** 이 뷰와, 이 뷰가 읽는 모든 테이블(r)과 뷰(v, 구체화된 뷰는 m) */
  uses: { name: string; kind: string; invoker: boolean; definition: string | null }[]
}

/** 앱이 만든 함수 */
export interface RoutineInfo {
  /** 스키마를 붙인 이름 */
  name: string
  shortName: string
  /** 부를 때 쓰는 이름 */
  target: string
  /** 이름과 인자의 자료형 */
  signature: string
  names: string[]
  types: string[]
  returns: string
  /** 데이터를 바꿀 수 있음 */
  volatile: boolean
  definer: boolean
  /** 외부에서 부를 수 있음 */
  exposed: boolean
  body: string
  called: Set<string>
}

export interface Catalog {
  tables: TableInfo[]
  routines?: RoutineInfo[]
  views?: ViewInfo[]
  /** RLS를 우회해 읽을 수 있는 뷰 */
  unsafeViews: string[]
  /** 외부에서 호출할 수 있는 SECURITY DEFINER 함수 */
  definerFunctions: string[]
  /** 직접, 또는 다른 함수를 거쳐 회원이 바꿀 수 있는 user_metadata를 보는 함수 */
  metadataFunctions: MetadataFunction[]
  functions: SqlFunction[]
}

export interface SqlFunction {
  /** 스키마를 뺀 이름 */
  shortName: string
  /** 주석을 뺀 본문 */
  body: string
  /** 본문이 부르는 이름 */
  called: Set<string>
}

const NOT_EXTENSION = (oid: string) =>
  `not exists (select 1 from pg_depend d where d.objid = ${oid} and d.deptype = 'e')`

const TABLES = `
select 'public.' || c.relname as name, c.relrowsecurity as "rlsEnabled",
  (select json_agg(json_build_object(
      'name', a.attname, 'type', format_type(coalesce(nullif(t.typbasetype, 0), a.atttypid), case when t.typbasetype = 0 then a.atttypmod else t.typtypmod end),
      'notNull', a.attnotnull or t.typnotnull, 'hasDefault', a.atthasdef or a.attidentity = 'd',
      'generated', a.attgenerated <> '' or a.attidentity = 'a',
      'enumValues', (select json_agg(e.enumlabel order by e.enumsortorder) from pg_enum e
                     where e.enumtypid = coalesce(nullif(t.typbasetype, 0), a.atttypid)),
      'fk', (select json_build_object('table', fn.nspname || '.' || fc.relname, 'column', fa.attname)
             from pg_constraint k join pg_class fc on fc.oid = k.confrelid join pg_namespace fn on fn.oid = fc.relnamespace
             join pg_attribute fa on fa.attrelid = k.confrelid and fa.attnum = k.confkey[1]
             where k.conrelid = c.oid and k.contype = 'f' and k.conkey = array[a.attnum] limit 1)
    ) order by a.attnum)
   from pg_attribute a join pg_type t on t.oid = a.atttypid
   where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) as columns,
  (select json_agg(json_build_object('kind', i.indisprimary, 'columns',
      (select json_agg(a.attname order by a.attnum) from pg_attribute a where a.attrelid = c.oid and a.attnum = any(i.indkey))))
   from pg_index i where i.indrelid = c.oid and i.indisunique) as keys,
  (select json_agg(json_build_object('name', k.conname, 'definition', pg_get_constraintdef(k.oid)) order by k.conname) from pg_constraint k where k.conrelid = c.oid and k.contype = 'c') as checks,
  (select json_agg(json_build_object('name', p.polname,
      'command', case p.polcmd when 'r' then 'select' when 'a' then 'insert' when 'w' then 'update' when 'd' then 'delete' else 'all' end,
      'roles', (select json_agg(case when r = 0 then 'public' else pg_get_userbyid(r)::text end) from unnest(p.polroles) r),
      'permissive', p.polpermissive,
      'using', pg_get_expr(p.polqual, p.polrelid), 'check', pg_get_expr(p.polwithcheck, p.polrelid)) order by p.polname)
   from pg_policy p where p.polrelid = c.oid) as policies
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and ${NOT_EXTENSION('c.oid')}
order by c.relname`

const LINKS = `
select 'public.' || c.relname as name, n.nspname || '.' || f.relname as target,
  (select json_agg(a.attname order by o) from unnest(k.conkey) with ordinality x(num, o) join pg_attribute a on a.attrelid = k.conrelid and a.attnum = x.num) as columns,
  (select json_agg(a.attname order by o) from unnest(k.confkey) with ordinality x(num, o) join pg_attribute a on a.attrelid = k.confrelid and a.attnum = x.num) as targets
from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_class f on f.oid = k.confrelid join pg_namespace n on n.oid = f.relnamespace
where k.contype = 'f' and cardinality(k.conkey) > 1 and c.relnamespace = 'public'::regnamespace
order by k.conname`

const VIEWS = `
select 'public.' || c.relname as name from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm') and ${NOT_EXTENSION('c.oid')}
  and not coalesce(c.reloptions && array['security_invoker=true', 'security_invoker=on', 'security_invoker=1'], false)
  and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select'))
order by 1`

const INVOKER = "coalesce(c.reloptions && array['security_invoker=true', 'security_invoker=on', 'security_invoker=1'], false)"

const VIEW_DETAILS = `
with recursive used(view, rel) as (
  select c.oid, c.oid from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm') and ${NOT_EXTENSION('c.oid')}
    and (has_any_column_privilege('anon', c.oid, 'select') or has_any_column_privilege('authenticated', c.oid, 'select'))
  union
  select u.view, d.refobjid from used u join pg_rewrite r on r.ev_class = u.rel join pg_class e on e.oid = u.rel and e.relkind in ('v', 'm')
    join pg_depend d on d.classid = 'pg_rewrite'::regclass and d.objid = r.oid and d.refclassid = 'pg_class'::regclass and d.refobjid <> u.rel
)
select 'public.' || v.relname as name, pg_relation_is_updatable(v.oid, true) as updatable,
  (select json_agg(a.attname order by a.attnum) from pg_attribute a where a.attrelid = v.oid and a.attnum > 0 and not a.attisdropped) as columns,
  (select coalesce(json_agg(distinct p.pronamespace::regnamespace::text || '.' || p.proname), '[]') from used f join pg_rewrite r on r.ev_class = f.rel join pg_depend d on d.classid = 'pg_rewrite'::regclass and d.objid = r.oid and d.refclassid = 'pg_proc'::regclass
    join pg_proc p on p.oid = d.refobjid where f.view = v.oid and p.pronamespace::regnamespace::text not in ('pg_catalog', 'auth', 'extensions')) as calls,
  json_agg(json_build_object('name', n.nspname || '.' || c.relname, 'kind', case c.relkind when 'p' then 'r' else c.relkind::text end, 'invoker', ${INVOKER},
    'definition', case when c.relkind in ('v', 'm') then pg_get_viewdef(c.oid) end) order by c.oid) as uses
from used u join pg_class v on v.oid = u.view join pg_class c on c.oid = u.rel join pg_namespace n on n.oid = c.relnamespace
group by v.oid, v.relname order by v.relname`

const FUNCTIONS = `
select distinct 'public.' || p.proname as name from pg_proc p
where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
  and ${NOT_EXTENSION('p.oid')}
  and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
order by 1`

const BODIES = `
select n.nspname || '.' || p.proname as name, coalesce(nullif(p.prosrc, ''), pg_get_functiondef(p.oid)) as body
from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
where l.lanname in ('sql', 'plpgsql') and n.nspname not in ('pg_catalog', 'information_schema') and p.prokind = 'f'
  and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype) and ${NOT_EXTENSION('p.oid')}
order by p.oid`

const ROUTINES = `
select n.nspname || '.' || p.proname as name, p.proname as "shortName", quote_ident(n.nspname) || '.' || quote_ident(p.proname) as target,
  quote_ident(n.nspname) || '.' || quote_ident(p.proname) || '(' || (select coalesce(string_agg(format_type(t, null), ', ' order by o), '') from unnest(p.proargtypes) with ordinality x(t, o)) || ')' as signature,
  coalesce((select json_agg(coalesce(a, '') order by o) from unnest(p.proargnames, p.proargmodes) with ordinality x(a, m, o) where m is null or m in ('i', 'b', 'v')), '[]') as names,
  coalesce((select json_agg(format_type(t, null) order by o) from unnest(p.proargtypes) with ordinality x(t, o)), '[]') as types,
  format_type(p.prorettype, null) as returns, p.provolatile = 'v' as volatile, p.prosecdef as definer,
  n.nspname = 'public' and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute')) as exposed,
  coalesce(nullif(p.prosrc, ''), pg_get_functiondef(p.oid)) as body
from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
where l.lanname in ('sql', 'plpgsql') and p.prokind = 'f' and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
  and n.nspname not in ('pg_catalog', 'information_schema', 'auth', 'storage', 'extensions', 'realtime', 'vault') and ${NOT_EXTENSION('p.oid')}
order by p.oid`

interface RawTable {
  name: string
  rlsEnabled: boolean
  columns: Column[] | null
  keys: { kind: boolean; columns: string[] | null }[] | null
  checks: Check[] | null
  policies: Policy[] | null
}

export async function readCatalog(db: PGlite): Promise<Catalog> {
  const raw = (await db.query<RawTable>(TABLES)).rows
  const tables = raw.map((row): TableInfo => ({
    name: row.name,
    rlsEnabled: row.rlsEnabled,
    columns: row.columns ?? [],
    primaryKey: row.keys?.find((key) => key.kind)?.columns ?? [],
    uniques: (row.keys ?? []).filter((key) => !key.kind).map((key) => key.columns ?? []),
    checks: row.checks ?? [],
    policies: row.policies ?? [],
    owner: null,
  }))
  for (const { name, ...link } of (await db.query<Link & { name: string }>(LINKS)).rows) {
    const table = tables.find((t) => t.name === name)
    if (table) table.links = [...(table.links ?? []), link]
  }
  for (const table of tables) table.owner = inferOwner(table, tables)
  for (const table of tables) table.owner ??= ownerViaParent(table, tables)
  const names = async (sql: string) => (await db.query<{ name: string }>(sql)).rows.map((row) => row.name)
  const bodies = (await db.query<MetadataFunction>(BODIES)).rows
  const routines = (await db.query<Omit<RoutineInfo, 'called'>>(ROUTINES)).rows.map((r) => ({ ...r, body: withoutComments(r.body), called: calledNames(withoutComments(r.body)) }))
  return { tables, routines, views: (await db.query<ViewInfo>(VIEW_DETAILS)).rows, unsafeViews: await names(VIEWS), definerFunctions: await names(FUNCTIONS),
    metadataFunctions: metadataFunctions(bodies),
    // Supabase가 제공하는 함수의 본문은 권한을 정하지 않는다.
    functions: bodies.filter(({ name }) => !/^(auth|storage|extensions|realtime|vault)\./.test(name)).map(({ name, body }) => ({ shortName: shortName(name), body: withoutComments(body), called: calledNames(body) })) }
}

/** 이 함수와, 이 함수가 부르는 앱의 함수 */
export function reachedBy(routine: RoutineInfo, all: RoutineInfo[]): RoutineInfo[] {
  const reached = new Set([routine])
  for (const { called } of reached) for (const other of all) if (called.has(other.shortName)) reached.add(other)
  return [...reached]
}

/** 정책이 부르는 함수. 권한을 바꾸면 정책까지 달라진다. */
export function helpersOf(tables: TableInfo[], all: RoutineInfo[]): Set<string> {
  const names = calledNames(tables.flatMap(({ policies }) => policies.flatMap(({ using, check }) => [using ?? '', check ?? ''])).join('\n'))
  return new Set(all.filter(({ shortName }) => names.has(shortName)).flatMap((r) => reachedBy(r, all)).map(({ signature }) => signature))
}

export function metadataFunctions(all: MetadataFunction[]): MetadataFunction[] {
  const functions = all.map(({ name, body }) => ({ name, body: withoutComments(body), called: calledNames(body) }))
  // user_metadata를 직접 보는 함수에서 시작해, 그것을 부르는 함수를 더 없을 때까지 더한다.
  const found = new Set(functions.filter(({ body }) => mentionsMetadata(body)))
  for (const inner of found) for (const outer of functions) if (outer.called.has(shortName(inner.name))) found.add(outer)
  return functions.filter((f) => found.has(f)).map((start) => {
    const reached = new Set([start])
    for (const { called } of reached) for (const other of found) if (called.has(shortName(other.name))) reached.add(other)
    return { name: start.name, body: [...reached].map((f) => f.body).join('\n;\n') }
  })
}

const OWNER_NAMES = ['user_id', 'owner_id', 'author_id', 'created_by', 'profile_id', 'userId', 'ownerId']

/** 행의 주인이 아니라 처리한 사람을 적는 컬럼 */
const HANDLER = /^(updated|modified|edited|reviewed|approved|granted|deleted)_?by(_id)?$/i

/** 이 행의 당사자인 회원을 가리키는 컬럼 */
export const partiesOf = (table: TableInfo, tables: TableInfo[]): string[] =>
  table.columns.filter((column) => pointsToUser(column, tables) && !HANDLER.test(column.name)).map((column) => column.name)

function inferOwner(table: TableInfo, tables: TableInfo[]): Owner | null {
  const elsewhere = table.columns.filter((column) => column.fk && !pointsToUser(column, tables)).map((column) => column.name)
  const inPolicy = table.columns
    .map((column) => column.name)
    .filter((name) => !elsewhere.includes(name) && table.policies.some((p) => comparesOwner(p.using, name) || comparesOwner(p.check, name)))
  const members = table.columns.filter((column) => pointsToUser(column, tables))
  const main = members.filter(({ name }) => !HANDLER.test(name) || inPolicy.includes(name))
  const candidates = (main.length > 0 ? main : members.filter((column) => column.notNull)).map((column) => column.name)

  if (candidates.length > 0) {
    if (candidates.length === 1) return { column: candidates[0]!, source: 'fk' }
    const narrowed = candidates.filter((name) => inPolicy.includes(name))
    if (narrowed.length === 1) return { column: narrowed[0]!, source: 'fk' }
    if (narrowed.length > 1) return null
    // reviewed_by처럼 비워 둘 수 있는 회원 컬럼보다 반드시 있어야 하는 하나가 주인에 가깝다.
    const required = candidates.filter((name) => table.columns.some((column) => column.name === name && column.notNull))
    const named = OWNER_NAMES.find((name) => candidates.includes(name))
    if (named) return { column: named, source: 'fk' }
    return required.length === 1 ? { column: required[0]!, source: 'fk', others: candidates.filter((name) => name !== required[0]) } : null
  }
  if (inPolicy.length > 0) return inPolicy.length === 1 ? { column: inPolicy[0]!, source: 'policy' } : null
  const named = OWNER_NAMES.find((name) => !elsewhere.includes(name) && table.columns.some((column) => column.name === name))
  return named ? { column: named, source: 'name' } : null
}

/** profiles(id, user_id unique)처럼 별도 id를 쓰는 1:1 테이블을 참조하는 컬럼을 소유자로 본다. */
function ownerViaParent(table: TableInfo, tables: TableInfo[]): Owner | null {
  const candidates = table.columns.flatMap((column): Owner[] => {
    const parent = column.fk && tables.find((t) => t.name === column.fk!.table)
    const owner = parent?.owner
    if (!parent || parent === table || owner?.source !== 'fk') return []
    const oneToOne = [parent.primaryKey, ...parent.uniques].some((key) => key.length === 1 && key[0] === owner.column)
    return oneToOne ? [{ column: column.name, source: 'parent', via: { ...column.fk!, owner: owner.column } }] : []
  })
  if (candidates.length === 1) return candidates[0]!
  return candidates.find((owner) => OWNER_NAMES.includes(owner.column)) ?? null
}

/** 외래 키를 따라가면 auth.users.id에 닿는지 확인한다. */
export function pointsToUser(column: Column, tables: TableInfo[], depth = 0): boolean {
  if (!column.fk || depth > 10) return false
  if (column.fk.table === 'auth.users') return column.fk.column === 'id'
  const next = tables.find((t) => t.name === column.fk!.table)?.columns.find((c) => c.name === column.fk!.column)
  return next ? pointsToUser(next, tables, depth + 1) : false
}

/** 정책 식이 이 컬럼을 auth.uid()와 비교하는지 확인한다. 하위 쿼리의 다른 테이블 컬럼은 세지 않는다. */
export function comparesOwner(expression: string | null, column: string): boolean {
  if (!expression) return false
  const text = expression
    .replace(/\(\s*select\s+auth\.uid\(\)(\s+as\s+\w+)?\s*\)/gi, 'auth.uid()')
    .replaceAll('auth.uid()', '@uid')
    .replace(/::(character varying|[a-z_]+)/g, '')
    .replace(/[()]/g, ' ')
  const name = `(?:"${escape(column.replaceAll('"', '""'))}"|${escape(column)})`
  return new RegExp(String.raw`@uid\s*=\s*${name}(?![\w.])|(?<![\w."])${name}\s*=\s*@uid`).test(text)
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const SENSITIVE: [label: string, words: RegExp][] = [
  ['이메일', /(^|_)e?mail(_address)?$|이메일/],
  ['연락처', /(^|_)(phone|mobile|tel|telephone|cellphone)(_(number|no|num))?$|연락처|전화|휴대폰/],
  ['주소', /(^|_)(address|addr|zipcode|postal_code)(_?\d|_detail|_line_?\d)?$|주소/],
  ['생년월일', /(^|_)(birth|birthday|birthdate|birth_date|date_of_birth|dob)$|생년월일|생일/],
  ['비밀번호', /(^|_)(password|passwd|pwd)(_hash)?$|비밀번호/],
  ['토큰', /(^|_)(token|secret|api_key|private_key)$|토큰/],
  ['신분 정보', /(^|_)(ssn|passport(_number)?|resident_(number|no)|rrn)$|주민/],
  ['결제 정보', /(^|_)(card_number|iban|bank_account|account_number)$|계좌|카드번호/],
]

/** 민감해 보이는 컬럼이면 사용자에게 보여줄 이름, 아니면 null */
export function sensitiveLabel(column: string): string | null {
  const snake = column.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()
  return SENSITIVE.find(([, words]) => words.test(snake))?.[0] ?? null
}
