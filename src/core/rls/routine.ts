import type { PGlite } from '@electric-sql/pglite'
import { type Catalog, helpersOf, reachedBy, type RoutineInfo, sensitiveLabel, type TableInfo } from './catalog'
import { tablesBehind } from './join'
import { mentionsMetadata, withoutComments } from './metadata'
import type { Promotions } from './promotion'
import { allowedValues, ownerRowGone, partyGone, type Row, type SeedResult, unprivileged } from './seed'
import { callAs } from './session'
import { ident, literal, tableSql } from './sql'
import { type Actor, type AttackResult, type Operation, USER_A, USER_B } from './types'
import { labelsIn, mentions, rowIs, type Secret, secretsOf } from './view'

const MAX_CALLS = 24
const MAX_VALUES = 8
/** 함수 하나에 쓰는 시간. PC 속도에 따라 결과가 달라지지 않게 넉넉히 둔다. 한 번의 호출은 중간에 멈출 수 없다. */
const BUDGET_MS = 4000
const MARK = '뚫어봄 표시'
/** 이 이름의 값은 다른 회원이 모르므로 공격에 쓰지 않는다. */
const UNKNOWABLE = /token|code|secret|invite|invitation|hash|passw|(^|_)(key|pin)$/i
/** 신고는 누가 해도 되는 일이고, 표시만 남기기도 한다. */
const REPORT = /report|flag/i
/** 맡은 사람을 적는 컬럼은 부른 회원으로 바꾸는 것이 정상일 수 있다. */
const ASSIGNEE = /assign|claim|handler|holder|reviewer/i
const OPERATIONS: Operation[] = ['select', 'insert', 'update', 'delete']

export interface RoutineAttacks {
  attacks: AttackResult[]
  /** 본인에게만 동작하는 것을 확인한 함수 */
  closed: Set<string>
}

interface Context {
  db: PGlite
  catalog: Catalog
  seeded: SeedResult
  promotions: Promotions
  secrets: Secret[]
  watched: Watched[]
  snapshot: string
  /** 정책이 부르는 함수. 권한을 바꾸면 정책까지 달라진다. */
  helpers: Set<string>
}

/** 함수를 부르기 전후를 비교할 테이블 */
interface Watched {
  table: TableInfo
  rowA: Row
  rowB: Row
  /** 정책이 소속을 확인하는 테이블에서 A의 조직을 가리키는 컬럼 */
  organization?: string
}

/** A의 id를 넣어 비회원과 다른 회원으로 함수를 부르고, 나온 값과 바뀐 행을 본다. */
export async function attackRoutines(db: PGlite, catalog: Catalog, seeded: SeedResult, promotions: Promotions): Promise<RoutineAttacks> {
  const found: RoutineAttacks = { attacks: [], closed: new Set() }
  const all = catalog.routines ?? []
  const routines = all.filter((r) => r.exposed && (r.definer || reachedBy(r, all).some((other) => other.definer && !other.exposed)))
  if (routines.length === 0) return found
  const watched = watchedTables(catalog, seeded)
  const context: Context = { db, catalog, seeded, promotions, secrets: secretsOf(catalog, seeded), watched, snapshot: snapshotSql(watched, catalog.tables), helpers: helpersOf(catalog.tables, all) }
  const open = new Set<string>()
  for (const routine of routines) {
    const { attacks, closed } = await attackRoutine(context, routine, reachedBy(routine, all))
    found.attacks.push(...attacks)
    if (closed) found.closed.add(routine.name)
    else open.add(routine.name)
  }
  for (const name of open) found.closed.delete(name)
  return found
}

function watchedTables(catalog: Catalog, seeded: SeedResult): Watched[] {
  const consulted = new Set(catalog.tables.flatMap((table) => OPERATIONS.flatMap((operation) => [...tablesBehind(table, operation, catalog)].filter((name) => name !== table.name))))
  return catalog.tables.flatMap((table): Watched[] => {
    const { rowA, rowB } = seeded.tables.get(table.name) ?? {}
    if (!rowA || !rowB) return []
    const organization = consulted.has(table.name) && rowB[table.owner?.column ?? ''] === USER_B
      ? table.columns.find(({ name, fk }) => fk && name !== table.owner!.column && fk.table !== 'auth.users' && rowA[name] != null && rowA[name] !== rowB[name])?.name : undefined
    return [{ table, rowA, rowB, organization }]
  })
}

/** 테이블마다 A의 행, B의 행, 전체 행 수, A의 이름으로 된 행 수, B가 A의 조직에 들어 있는지와, B의 id만 적힌 값의 수를 한 번에 읽는다. */
function snapshotSql(watched: Watched[], tables: TableInfo[]): string {
  const parts = watched.map(({ table, rowA, rowB, organization }) => {
    const from = `from ${tableSql(table.name)} z`
    const [isA, isB] = [rowIs(table, rowA), rowIs(table, rowB)]
    const owner = table.owner?.column
    const count = (where?: string) => (where ? `(select count(*) ${from} where ${where})` : '0')
    return `json_build_object('a', ${isA ? `(select to_jsonb(z) ${from} where ${isA} limit 1)` : 'null'}, 'b', ${isB ? `(select to_jsonb(z) ${from} where ${isB} limit 1)` : 'null'}, 'n', (select count(*) ${from}),
      'asA', ${count(owner && rowA[owner] != null ? `${ident(owner)}::text = ${literal(rowA[owner])}` : undefined)},
      'joined', ${count(organization && `${ident(organization)}::text = ${literal(rowA[organization]!)} and ${ident(owner!)}::text = ${literal(USER_B)}`)})`
  })
  const traces = tables.flatMap((table) => {
    const columns = table.columns.filter(({ type }) => type === 'uuid' || familyOf(type) === 'text')
    return columns.length > 0 ? [`(select count(*) from ${tableSql(table.name)} z cross join lateral (values ${columns.map(({ name }) => `(z.${ident(name)}::text)`).join(', ')}) c(v) where c.v = ${literal(USER_B)})`] : []
  })
  return `select json_build_object('tables', json_build_array(${parts.join(',\n')}), 'traces', ${traces.length > 0 ? traces.join(' + ') : '0'}) as state`
}

type Json = Record<string, unknown>
interface State {
  tables: { a: Json | null; b: Json | null; n: number; asA: number; joined: number }[]
  /** B의 id만 적힌 값의 수. 늘었으면 부른 회원이 당사자로 남은 것이다. */
  traces: number
}

interface Effect {
  operation: Exclude<Operation, 'select'>
  table: string
  kind: NonNullable<NonNullable<AttackResult['routine']>['kind']>
  columns?: string[]
  /** 부른 회원이 당사자로 남음. 구매나 신고처럼 남의 행을 바꾸는 것이 정상일 수 있다. */
  signed?: boolean
}

function effectsOf(before: State, after: State, watched: Watched[], values: string[]): Effect[] {
  const signed = after.traces > before.traces
  return watched.flatMap(({ table }, i): Effect[] => {
    const [was, now] = [before.tables[i]!, after.tables[i]!]
    const effect = (operation: Effect['operation'], kind: Effect['kind']) => ({ operation, kind, table: table.name })
    const effects: Effect[] = []
    const changes = (from: Json | null, to: Json | null) => (from && to ? Object.keys(to).filter((name) => JSON.stringify(from[name]) !== JSON.stringify(to[name])) : [])
    const raised = (from: Json | null, to: Json | null) => changes(from, to).some((name) => isPrivilege(table, name, to![name]) && !isPrivilege(table, name, from![name]))
    if (was.a && !now.a) effects.push(effect('delete', 'deleted'))
    const changed = changes(was.a, now.a)
    if (raised(was.a, now.a)) effects.push(effect('update', 'raisedOther'))
    else if (changed.some((name) => String(now.a![name]).includes(MARK))) effects.push(effect('update', 'written'))
    else if (changed.length > 0) effects.push({ ...effect('update', changeOf(table, changed, was.a!, now.a!, values, signed)), columns: changed, signed })
    if (raised(was.b, now.b)) effects.push(effect('update', 'raisedSelf'))
    if (now.joined > was.joined) effects.push(effect('insert', 'joined'))
    if (now.asA > was.asA) effects.push(effect('insert', 'added'))
    return effects
  })
}

/** 주인, 상태, 글자가 바뀌었는지, 좋아요처럼 누가 해도 되는 변경일 수 있는지 나눈다. */
function changeOf(table: TableInfo, changed: string[], was: Json, now: Json, values: string[], signed: boolean): 'taken' | 'altered' | 'changed' {
  const owner = table.owner?.column
  if (owner && !ASSIGNEE.test(owner) && changed.includes(owner) && now[owner] === USER_B) return 'taken'
  // 재고나 참여 인원처럼 개수를 하나씩, 또는 넣은 만큼 바꾸는 일은 상태가 함께 바뀌어도 의도한 기능일 수 있다.
  const counts = changed.some((name) => typeof now[name] === 'number' && ['1', ...values].includes(String(Math.abs(Number(now[name]) - Number(was[name] ?? 0)))))
  if (signed || counts) return 'changed'
  const altered = changed.some((name) => {
    const column = table.columns.find((c) => c.name === name)
    if (!column || REPORT.test(name) || (typeof now[name] === 'string' && REPORT.test(now[name]))) return false
    if (typeof now[name] === 'number') {
      // 넣은 숫자가 그대로 들어간 것만 센다. 0에서 바뀐 것은 더한 것과 나눌 수 없다.
      const [from, to] = [Number(was[name] ?? 0), now[name]]
      return from !== 0 && values.includes(String(to))
    }
    return column.type === 'boolean' || column.enumValues !== null || (familyOf(column.type) === 'text' && !column.type.endsWith('[]'))
  })
  return altered ? 'altered' : 'changed'
}

const isPrivilege = (table: TableInfo, column: string, value: unknown) =>
  value === true ? /^(is_?)?(super_?)?(admin|staff|moderator|manager|owner)$/i.test(column) : typeof value === 'string' && unprivileged(table, column, value) !== undefined

const STRONG = new Set<Effect['kind']>(['deleted', 'written', 'altered', 'taken', 'raisedSelf', 'raisedOther'])

interface Call {
  values: string[]
  /** A의 행에서 가져온 값을 넣음 */
  targeted: boolean
  /** 그 값이 id라서 A의 행 하나를 가리킴 */
  pointed: boolean
}

async function attackRoutine(context: Context, routine: RoutineInfo, reached: RoutineInfo[]): Promise<{ attacks: AttackResult[]; closed: boolean }> {
  const { db, catalog, seeded, watched, snapshot, secrets, promotions } = context
  const body = reached.map((r) => r.body).join('\n;\n')
  if (mayNotEnd(body)) return { attacks: [], closed: false }

  // 다른 테이블의 id를 넣어도 얻을 것이 없다. 어느 테이블을 보는지 모르면 모두 쓴다.
  const looked = watched.filter(({ table }) => mentions(body, table.name.slice('public.'.length)))
  const { calls, complete } = callsFor(routine, catalog, looked.length > 0 ? looked : watched)
  const started = Date.now()
  const follow = reached.filter((r) => r.definer && !context.helpers.has(r.signature)).map((r) => `alter function ${r.signature} security invoker;`).join(' ')
  const run = async (actor: Actor, { values }: Call, setup = '') => {
    const sql = `select to_jsonb(r) as r from ${routine.target}(${values.map((value, i) => `${literal(value)}::${routine.types[i]}`).join(', ')}) r`
    const done = await callAs(db, actor, sql, setup, routine.volatile ? snapshot : `select '{"tables":[],"traces":0}'::json as state`)
    if (!done.ok) return { ok: false as const, code: done.code, message: done.message, rows: [] as Row[], effects: [] as Effect[], touched: false }
    const [before, after] = [done.before as State, done.after as State]
    return { ok: true as const, rows: done.rows.flatMap((r) => asRow(r, routine.shortName)), effects: effectsOf(before, after, routine.volatile ? watched : [], values), touched: JSON.stringify(before) !== JSON.stringify(after) }
  }
  const entry = (actor: Actor, operation: Operation, outcome: AttackResult['outcome'], routineOf: Partial<NonNullable<AttackResult['routine']>> = {}, more: Partial<AttackResult> = {}): AttackResult =>
    ({ actor, operation, table: routine.name, outcome, affectedRows: outcome === 'allowed' ? 1 : 0, routine: { signature: routine.signature, labels: [], ...routineOf }, ...more })

  // 본인에게 되는 일을 먼저 본다. 안 되면 막힌 것인지 잘못 부른 것인지 알 수 없다.
  let own: Awaited<ReturnType<typeof run>> | undefined
  const works: Call[] = []
  for (const call of calls) {
    if (Date.now() - started > BUDGET_MS / 2) break
    const tried = await run('userA', call)
    if (!tried.rows.some(tells) && !tried.touched) continue
    own ??= tried
    works.push(call)
  }
  const attacks: AttackResult[] = []
  const ownOperations = new Set<Operation>(own?.effects.map(({ operation }) => operation) ?? [])
  if (own && (own.rows.length > 0 && routine.returns !== 'void' || ownOperations.size === 0)) ownOperations.add('select')
  for (const operation of ownOperations) attacks.push(entry('userA', operation, 'allowed', {}, operation === 'select' && own ? { rows: own.rows.slice(0, 5) } : {}))

  const mentioned = looked.filter(({ table, rowB }) => rowB[table.owner?.column ?? ''] != null)
  const withoutRosters = mentioned.map(({ table, rowB }) => ownerRowGone(table, rowB[table.owner!.column]!)).join(' ')
  // 받는 사람처럼 A의 행에 B가 당사자로 있으면, 그래서 되는 일일 수 있다.
  const withoutParties = looked.flatMap(({ table, rowA }) => {
    const [columns, where] = [table.columns.filter(({ name }) => rowA[name] === USER_B).map(({ name }) => name), rowIs(table, rowA)]
    return columns.length > 0 && where ? [partyGone(table, columns, where)] : []
  }).join(' ')
  const apart = `${withoutRosters} ${withoutParties}`.trim()
  const signed = new Set<string>()
  let unsure = false
  let ran = 0
  for (const actor of ['anon', 'userB'] as const) {
    const best = new Map<string, AttackResult>()
    const note = (result: AttackResult) => {
      const known = best.get(result.operation)
      if (!known || weight(result) > weight(known)) best.set(result.operation, result)
    }
    for (const call of calls) {
      if (Date.now() - started > BUDGET_MS) break
      ran++
      const tried = await run(actor, call)
      if (!tried.ok) {
        // 본인에게는 되던 호출이 다른 오류로 실패하면 막힌 것인지 알 수 없다.
        if (works.includes(call) && !REFUSED.test(tried.code)) unsure = true
        continue
      }
      const seen = evidence(tried, call, context)
      if (tried.rows.some((row) => Object.values(row).includes('true')) || (call.pointed && routine.returns !== 'void' && tried.rows.some(tells))) unsure = true
      if (seen.length === 0) continue
      const direct = await run(actor, call, follow)
      const already = new Set(evidence(direct, call, context).map(keyOf))
      const extra = seen.filter((e) => !already.has(keyOf(e)))
      if (extra.length === 0) { unsure = true; continue }
      const outside = apart && actor === 'userB' ? new Set(evidence(await run(actor, call, apart), call, context).map(keyOf)) : undefined
      for (const e of extra) {
        // 자기 행을 바꾸는 함수는 그 행이 없으면 아무 일도 하지 않는다.
        const roster = outside !== undefined && !outside.has(keyOf(e)) && !('kind' in e && e.kind === 'raisedSelf')
        if ('labels' in e) note(entry(actor, 'select', 'allowed', { labels: e.labels, base: sourceOf(tried.rows, call), weak: e.labels.length === 0 || roster }, { rows: tried.rows.slice(0, 5) }))
        else {
          const aimed = e.kind === 'altered' || e.kind === 'taken' ? call.pointed : call.targeted || e.kind === 'written' || e.kind === 'raisedSelf'
          if (e.signed) signed.add(e.table)
          note(entry(actor, e.operation, 'allowed', { base: e.table, kind: e.kind, columns: e.columns, weak: !STRONG.has(e.kind) || !aimed || roster }))
        }
      }
    }
    attacks.push(...best.values())
    for (const operation of ownOperations) if (!best.has(operation)) attacks.push(entry(actor, operation, 'blocked'))
  }

  // 회원이 부르면 당사자로 남는 일은 비회원이 불러도 같은 기능이다.
  for (const { routine: done } of attacks) if (done?.kind === 'altered' && signed.has(done.base!)) done.weak = true

  const leaked = attacks.some((a) => a.actor !== 'userA' && a.outcome === 'allowed')
  const settled = own !== undefined && !leaked && !unsure && complete && ran === calls.length * 2 && /\bauth\.(uid|jwt)\s*\(/i.test(body) && !mentionsMetadata(body) &&
    !/\b(or|union|except|execute)\b/i.test(withoutTexts(body)) && ![...promotions.changeable.keys()].some((name) => mentions(body, name.slice('public.'.length)))
  return { attacks, closed: settled && !(await dependsOnA()) }

  /** 읽힌 민감한 값이 들어 있던 테이블 */
  function sourceOf(rows: Row[], { values }: Call): string | undefined {
    const text = rows.flatMap((row) => Object.values(row)).join('\n')
    return looked.find(({ table, rowA, rowB }) => Object.entries(rowA).some(([name, value]) =>
      value && value.length >= 6 && sensitiveLabel(name) && value !== rowB[name] && !values.includes(value) && text.includes(value)))?.table.name
  }

  /** 합계처럼 A의 값이 그대로 나오지 않아도, A의 행을 없앴을 때 B의 결과가 달라지면 A의 정보가 섞여 있다. */
  async function dependsOnA(): Promise<boolean> {
    if (/^(void|uuid)$/.test(routine.returns)) return false
    const gone = looked.filter(({ table, rowA }) => rowA[table.owner?.column ?? ''] != null).map(({ table, rowA }) => ownerRowGone(table, rowA[table.owner!.column]!)).join(' ')
    for (const call of calls) {
      const outputs: string[] = []
      for (const setup of ['', '', gone]) outputs.push(JSON.stringify((await run('userB', call, setup)).rows))
      if (outputs.some((output) => output !== outputs[0])) return true
    }
    return false
  }
}

const REFUSED = /^(42501|P0001|P0002|28000|PGRST|PT)/

type Evidence = Effect | { labels: string[]; own: string[] }
const keyOf = (e: Evidence) => ('labels' in e ? `읽음 ${[...e.labels, ...e.own].toSorted().join()}` : `${e.kind} ${e.table}`)
const weight = ({ routine }: AttackResult) => (routine!.weak ? 0 : 10) + routine!.labels.length + (routine!.kind === 'joined' ? 5 : routine!.kind === 'altered' || routine!.kind === 'taken' || routine!.kind === 'changed' ? 0 : 1)

/** A의 정보가 나왔거나 A의 행이 바뀐 것. B가 인자로 넣은 값은 이미 아는 값이라 뺀다. */
function evidence({ rows, effects }: { rows: Row[]; effects: Effect[] }, { values }: Call, { secrets, watched }: Context): Evidence[] {
  const labels = labelsIn(rows, secrets.filter(({ value }) => !values.includes(value)))
  const text = rows.flatMap((row) => Object.values(row)).join('\n')
  const own = [...new Set(watched.flatMap(({ rowA, rowB }) => Object.entries(rowA).flatMap(([name, value]) =>
    (value && value.length >= 4 && value !== rowB[name] && !values.includes(value) && !Object.values(rowB).includes(value) && text.includes(value) ? [value] : []))))]
  if (!values.includes(USER_A) && text.includes(USER_A) && !own.includes(USER_A)) own.push(USER_A)
  return [...effects, ...(labels.length + own.length > 0 ? [{ labels, own }] : [])]
}

function asRow(value: unknown, name: string): Row[] {
  if (value === null || value === undefined) return []
  const text = (v: unknown) => (v === null || v === undefined ? null : typeof v === 'object' ? JSON.stringify(v) : String(v))
  return [typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).map(([key, v]) => [key, text(v)])) : { [name]: text(value) }]
}

/** 참이나 값이 하나라도 있음 */
const tells = (row: Row) => Object.values(row).some((value) => value !== null && value !== '' && value !== 'false' && value !== '[]' && value !== '{}' && value !== '0')

/** 넣어 볼 인자. 이름이 맞는 컬럼의 값부터 쓴다. complete가 false면 시험하지 못한 값이 있다. */
function callsFor(routine: RoutineInfo, catalog: Catalog, watched: Watched[]): { calls: Call[]; complete: boolean } {
  let complete = true
  const options = routine.types.map((type, i) => {
    const written = routine.names[i] ?? ''
    const name = written.replace(/^(p|v|in|_|target|the|arg)_+/i, '').replace(/^_+/, '')
    const plain = (values: string[]) => values.map((value) => ({ value, near: true, ofA: false, key: false }))
    if (UNKNOWABLE.test(written) || type.endsWith('[]') || /^json/.test(type)) {
      complete = false
      return plain([type.endsWith('[]') || /^json/.test(type) ? '{}' : type === 'uuid' ? '99999999-0000-4000-8000-000000000000' : /int|numeric/.test(type) ? '99999' : 'unknown'])
    }
    if (type === 'boolean') return plain(['true', 'false'])
    if (/^(date|timestamp)/.test(type)) return plain(['2026-01-01'])
    const same = catalog.tables.flatMap((table) => table.columns.filter((column) => familyOf(column.type) === familyOf(type)).map((column) => ({ table, column })))
    const allowed = [...new Set(same.filter(({ column }) => column.enumValues ? column.type === type : column.name === name)
      .flatMap(({ table, column }) => column.enumValues ?? allowedValues(table.checks, column.name)))]
    if (allowed.length > 0) return plain(allowed.slice(0, MAX_VALUES))
    const ofA = watched.flatMap(({ table, rowA }) => table.columns.filter((column) => familyOf(column.type) === familyOf(type) && rowA[column.name] != null && !UNKNOWABLE.test(column.name)).map((column) => {
      const key = table.primaryKey.includes(column.name)
      const near = column.name === name || (key && `${name.replace(/_?id$/i, '')}s` === table.name.slice('public.'.length))
      return { value: rowA[column.name]!, near, ofA: true, rank: near ? 0 : key ? 1 : 2, key: key || column.fk !== null }
    })).filter(({ near, key }) => near || key).toSorted((a, b) => a.rank - b.rank)
    if (type === 'uuid') ofA.push({ value: USER_A, near: /user|member|owner|^id$|^uid$/i.test(name) || !ofA.some(({ near }) => near), ofA: true, rank: 0, key: true })
    const numeric = /int|numeric|double|real/.test(type)
    const texts = familyOf(type) !== 'text' ? numeric ? ['1'] : [] : [...(/mail/i.test(name) ? ['a@example.test'] : []), MARK, '']
    const unique = new Map<string, { value: string; near: boolean; ofA: boolean; key: boolean }>()
    for (const option of [...ofA, ...plain(texts), ...(numeric ? [{ value: '7', near: false, ofA: false, key: false }] : [])]) if (!unique.has(option.value)) unique.set(option.value, option)
    const all = [...unique.values()].toSorted((a, b) => Number(b.near) - Number(a.near))
    if (all.length === 0 || (all.length > MAX_VALUES && (all[MAX_VALUES]!.near || !all[0]!.near))) complete = false
    return all.slice(0, MAX_VALUES)
  })
  // 이름이 맞는 값끼리의 조합을 먼저 시험한다.
  let combined: { values: string[]; targeted: boolean; pointed: boolean; near: boolean; rank: number }[] = [{ values: [], targeted: false, pointed: false, near: true, rank: 0 }]
  for (const option of options) {
    combined = combined.flatMap((call) => option.map(({ value, near, ofA, key }, i) => ({ values: [...call.values, value], targeted: call.targeted || ofA, pointed: call.pointed || (ofA && key), near: call.near && near, rank: call.rank + i })))
      .toSorted((a, b) => Number(b.near) - Number(a.near) || a.rank - b.rank)
    if (combined.length > 200) combined.length = 200
  }
  if (combined[MAX_CALLS]?.near) complete = false
  return { calls: combined.slice(0, MAX_CALLS), complete }
}

const familyOf = (type: string) => (/^(text|character|citext|bpchar|varchar)/.test(type) ? 'text' : /^(smallint|integer|bigint)$/.test(type) ? 'integer' : type.replace(/\(.*\)/, ''))

const withoutTexts = (sql: string) => withoutComments(sql).replace(/'(?:[^']|'')*'/g, "''")

/** 중간에 멈출 수 없으므로, 끝나는 조건이 보이지 않는 반복과 기다리는 함수는 부르지 않는다. */
function mayNotEnd(body: string): boolean {
  const text = withoutTexts(body)
  const loops = (text.match(/\bloop\b/gi) ?? []).length - (text.match(/\bend\s+loop\b/gi) ?? []).length
  const bounded = (text.match(/\bfor(each)?\s+[\w\s,"]+?\s+(slice\s+\d+\s+)?in\b/gi) ?? []).length
  return /\bpg_sleep/i.test(text) || loops > bounded
}
