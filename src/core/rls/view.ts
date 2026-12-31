import type { PGlite } from '@electric-sql/pglite'
import { allowedValues, ownerRowGone, removeRival, type Row, type SeedResult } from './seed'
import { type Catalog, helpersOf, reachedBy, sensitiveLabel, type TableInfo, type ViewInfo } from './catalog'
import { compareAs, runAs } from './session'
import { ident, literal, tableSql } from './sql'
import { type Actor, type AttackResult, type Operation, USER_A, USER_B } from './types'

const MAX_STATES = 24
const CHANGED_NOW = `xmin::text = (pg_current_xact_id()::text::bigint % 4294967296)::text`
/** 막는 규칙 때문에 실패한 것. 42501 권한과 RLS, 44000 check option, 나머지는 고칠 수 없는 뷰나 컬럼 */
const REFUSED = new Set(['42501', '44000', '55000', '0A000', '428C9'])
const UPDATABLE = { update: 4, insert: 8, delete: 16 } as const
type Write = keyof typeof UPDATABLE

export interface ViewAttacks {
  attacks: AttackResult[]
  /** 본인 것만 보이는 것을 확인한 뷰 */
  closed: Set<string>
}

interface Context {
  db: PGlite
  view: ViewInfo
  catalog: Catalog
  seeded: SeedResult
  secrets: Secret[]
  /** 원본 테이블에서 이미 되는 일 */
  open: AttackResult[]
}

/**
 * 뷰로 읽은 행과, 관련된 뷰가 모두 읽는 사람의 권한을 따를 때 읽히는 행을 비교한다.
 * 뷰에서만 보이는 행이 RLS를 우회한 행이다. 이어서 뷰로 A의 행을 바꾸고 A의 이름으로 추가해 본다.
 */
export async function attackViews(db: PGlite, catalog: Catalog, seeded: SeedResult, tableAttacks: AttackResult[], only?: string): Promise<ViewAttacks> {
  const found: ViewAttacks = { attacks: [], closed: new Set() }
  const views = (catalog.views ?? []).filter(({ name }) => !only || name === only)
  for (const name of new Set(views.flatMap(({ uses }) => uses.filter(({ kind }) => kind === 'm').map((used) => used.name))))
    await db.exec(`refresh materialized view ${tableSql(name)}`).catch(() => undefined)
  const secrets = secretsOf(catalog, seeded)
  for (const view of views) {
    const open = tableAttacks.filter((a) => a.outcome === 'allowed' && !a.blind && !a.condition && !a.roster && view.uses.some(({ name }) => name === a.table))
    const { attacks, closed } = await attackView({ db, view, catalog, seeded, secrets, open })
    found.attacks.push(...attacks)
    if (closed) found.closed.add(view.name)
  }
  return found
}

interface Attempt {
  attacks: AttackResult[]
  /** A에게 자기 행이 보임 */
  seen: boolean
  /** 새지 않았다고 말할 수 없는 이유가 있음 */
  unsure: boolean
}

const leaks = ({ attacks }: Attempt) => attacks.some((a) => a.actor !== 'userA' && a.outcome === 'allowed')
const harms = ({ attacks }: Attempt) => attacks.some((a) => a.actor !== 'userA' && a.outcome === 'allowed' && (a.operation !== 'select' || a.view!.labels.length > 0))

async function attackView(context: Context): Promise<{ attacks: AttackResult[]; closed: boolean }> {
  const base = await attempt(context, '', true)
  if (leaks(base)) return { attacks: base.attacks, closed: false }
  const tried = [base]
  let mild: AttackResult[] | undefined
  for (const { condition, setup } of statesOf(context)) {
    const changed = await attempt(context, setup, false)
    tried.push(changed)
    if (!leaks(changed)) continue
    const inState = [...base.attacks, ...changed.attacks.filter((a) => a.actor !== 'userA' && a.outcome === 'allowed').map((a) => ({ ...a, condition }))]
    if (harms(changed)) return { attacks: inState, closed: false }
    mild ??= inState
  }
  if (mild) return { attacks: mild, closed: false }
  const { view, seeded, catalog } = context
  const text = view.uses.map(({ definition }) => (definition ?? '').replace(/'(?:[^']|'')*'/g, "''")).join('\n')
  // 다른 갈래가 있거나, 누구인지 묻지 않거나, 앱의 함수를 부르는 뷰는 이번 데이터로 새지 않았다고 안전한 것은 아니다.
  const asksOnlyWho = view.calls.length === 0 && /\bauth\.uid\(\)/.test(text) && !/\b(or|union|except)\b/i.test(text)
  const ready = view.uses.every(({ kind, name }) => kind !== 'r' || seeded.tables.has(name) || !catalog.tables.some((t) => t.name === name))
  return { attacks: base.attacks, closed: asksOnlyWho && ready && tried.some(({ seen }) => seen) && tried.every(({ unsure }) => !unsure) }
}

async function attempt(context: Context, setup: string, withWrites: boolean): Promise<Attempt> {
  const { db, view, seeded, secrets } = context
  const target = tableSql(view.name)
  const read = (from: string) => `select ${view.columns.map((name) => `v.${ident(name)}::text as ${ident(name)}`).join(', ')} from ${from} v`
  const self = view.uses.find(({ name }) => name === view.name)!
  const direct = read(self.kind === 'm' ? `(${self.definition!.replace(/;\s*$/, '')})` : target)
  const follow = view.uses.filter(({ kind, invoker }) => kind === 'v' && !invoker).map(({ name }) => `alter view ${tableSql(name)} set (security_invoker = on);`).join(' ')
  const functions = functionsBehind(context)
  const ours = (rows: Row[]) => rows.filter((row) => !Object.values(row).some((value) => value !== null && seeded.others.has(value)))

  const result: Attempt = { attacks: [], seen: false, unsure: false }
  const own = await runAs(db, 'userA', read(target), setup)
  const mine = own.ok ? ours(own.rows as Row[]) : []
  result.seen = mine.length > 0
  result.attacks.push({ ...entry(view, 'userA', 'select'), outcome: result.seen ? 'allowed' : 'blocked', affectedRows: mine.length, columns: view.columns, rows: mine.slice(0, 5),
    ...(!own.ok && { code: own.code, message: own.message }) })
  for (const actor of ['anon', 'userB'] as const) {
    const compare = (behind?: typeof functions) => compareAs(db, actor, read(target), direct, setup + (behind?.setup ?? ''), follow + (behind?.follow ?? ''))
    let run = await compare(self.invoker ? functions : undefined)
    let through = self.invoker && functions !== undefined
    // 뷰만으로 새지 않으면 뷰가 부르는 함수로 새는지 본다.
    if (run.ok && run.comparable && !through && functions && without(ours(run.rows), run.direct).length === 0) {
      const behind = await compare(functions)
      if (behind.ok && behind.comparable && without(ours(behind.rows), behind.direct).some((row) => labelsIn([row], secrets).length > 0)) [run, through] = [behind, true]
    }
    if (!run.ok) {
      result.attacks.push({ ...entry(view, actor, 'select'), outcome: REFUSED.has(run.code) ? 'blocked' : 'error', affectedRows: 0, code: run.code, message: run.message })
      if (!REFUSED.has(run.code)) result.unsure = true
      continue
    }
    const rows = ours(run.rows)
    const only = run.comparable ? without(rows, run.direct) : []
    // 함수의 권한을 바꾸면 자기 것도 못 볼 수 있어, A의 민감한 값이 나온 행만 센다.
    const extra = through ? only.filter((row) => labelsIn([row], secrets).length > 0) : only
    const shared = without(rows, extra).length > without(without(rows, extra), mine).length
    if (extra.length === 0 && (shared || !run.comparable)) result.unsure = true
    else {
      const labels = labelsIn(extra, secrets)
      result.attacks.push({ ...entry(view, actor, 'select', labels), ...(through && extra.length > 0 && { view: { labels, through } }), outcome: extra.length > 0 ? 'allowed' : 'blocked', affectedRows: extra.length, columns: view.columns, rows: extra.slice(0, 5) })
    }
    if (withWrites || extra.length > 0) {
      const { attacks, unsure } = await write(context, actor, setup)
      result.attacks.push(...attacks)
      result.unsure ||= unsure
    }
  }
  return result
}

/** 뷰가 부르는 security definer 함수. 명단에 있어서 되는 일이 아닌지 보려고 B를 명단에서 뺀다. */
function functionsBehind({ view, catalog, seeded }: Context): { setup: string; follow: string } | undefined {
  const all = catalog.routines ?? []
  const helpers = helpersOf(catalog.tables, all)
  const reached = [...new Set(all.filter(({ name }) => view.calls.includes(name)).flatMap((r) => reachedBy(r, all)))]
  const read = new Set(view.uses.map(({ name }) => name))
  const definers = reached.filter((r) => r.definer && !helpers.has(r.signature))
  if (definers.length === 0) return undefined
  const body = reached.map((r) => r.body).join('\n')
  return {
    setup: catalog.tables.flatMap((table) => {
      const value = table.owner && seeded.tables.get(table.name)?.rowB[table.owner.column]
      // 뷰가 직접 읽는 테이블에서 B의 행을 지우면 B에게 보일 행도 사라진다.
      return value && !read.has(table.name) && mentions(body, table.name.slice('public.'.length)) ? [ownerRowGone(table, value)] : []
    }).join(' '),
    follow: definers.map((r) => ` alter function ${r.signature} security invoker;`).join(''),
  }
}

/** 뷰로 A의 행을 바꾸거나 지우고, A의 이름으로 추가해 본다. 원본 테이블에서도 되는 일은 뷰의 문제가 아니다. */
async function write(context: Context, actor: Actor, setup: string): Promise<Pick<Attempt, 'attacks' | 'unsure'>> {
  const { db, view, catalog, seeded, open } = context
  const possible = (['update', 'delete', 'insert'] as const).filter((operation) => (view.updatable & UPDATABLE[operation]) > 0)
  if (possible.length === 0) return { attacks: [], unsure: false }
  const tables = view.uses.filter(({ kind }) => kind === 'r')
  const table = tables.length === 1 ? catalog.tables.find(({ name }) => name === tables[0]!.name) : undefined
  const seed = table && seeded.tables.get(table.name)
  if (!table || !seed) return { attacks: [], unsure: true }

  const target = tableSql(view.name)
  const { rowA, rowB } = seed
  const isA = rowIs(table, rowA)
  const key = [...table.primaryKey, table.owner?.column ?? '', ...table.columns.map(({ name }) => name)]
    .find((name) => view.columns.includes(name) && rowA[name] != null && rowA[name] !== rowB[name])
  const found: AttackResult[] = []
  let unsure = false
  const attempted = async (operation: Write, sqls: string[], check: string, before = '') => {
    if (open.some((a) => a.table === table.name && a.actor === actor && a.operation === operation)) {
      unsure = true
      return
    }
    let last: AttackResult | undefined
    for (const sql of sqls) {
      const run = await runAs(db, actor, sql, `${setup} ${before}`, check)
      const base = { ...entry(view, actor, operation), view: { base: table.name, labels: [] } }
      last = run.ok ? { ...base, outcome: run.checked?.ok === true ? 'allowed' : 'blocked', affectedRows: run.checked?.ok === true ? 1 : 0 }
        : { ...base, outcome: REFUSED.has(run.code) ? 'blocked' : 'error', affectedRows: 0, code: run.code, message: run.message }
      if (last.outcome === 'allowed') break
    }
    if (last?.outcome === 'error') unsure = true
    if (last) found.push(last)
  }
  const replica = 'set local session_replication_role = replica;'
  for (const operation of possible) {
    if (operation === 'insert') {
      const owner = table.owner?.column
      const input = Object.entries(seed.insertAsA).filter(([name]) => view.columns.includes(name))
      if (!owner || rowA[owner] == null || !input.some(([name]) => name === owner)) continue
      await attempted('insert', [`insert into ${target} (${input.map(([name]) => ident(name)).join(', ')}) values (${input.map(([, value]) => (value === null ? 'null' : literal(value))).join(', ')})`],
        `select exists(select 1 from ${tableSql(table.name)} where ${ident(owner)}::text = ${literal(rowA[owner]!)} and ${CHANGED_NOW}) as ok`, seed.makeRoom ?? removeRival(table, rowA[owner], rowA))
    } else if (!key || !isA) unsure = true
    else {
      const where = `where ${ident(key)}::text = ${literal(rowA[key]!)}`
      if (operation === 'delete')
        await attempted('delete', [`delete from ${target} ${where}`], `select not exists(select 1 from ${tableSql(table.name)} where ${isA}) as ok`, replica)
      else
        await attempted('update', [...view.columns.filter((name) => name !== key), key].map((name) => `update ${target} set ${ident(name)} = ${ident(name)} ${where}`),
          `select exists(select 1 from ${tableSql(table.name)} where ${isA} and ${CHANGED_NOW}) as ok`, replica)
    }
  }
  return { attacks: found, unsure }
}

/** 뷰가 보는 컬럼마다 A의 행을 다른 값으로 바꾼 상태. 테스트 데이터가 우연히 뷰의 조건에 맞지 않을 수 있다. */
function statesOf({ view, catalog, seeded }: Context): { condition: string; setup: string }[] {
  const definitions = view.uses.flatMap(({ name, definition }) => (definition ? [{ name, definition }] : []))
  const refresh = view.uses.filter(({ kind }) => kind === 'm').map(({ name }) => `refresh materialized view ${tableSql(name)};`).join(' ')
  const states = view.uses.flatMap(({ name }) => {
    const table = catalog.tables.find((t) => t.name === name)
    const row = seeded.tables.get(name)?.rowA
    const isA = table && row && rowIs(table, row)
    if (!isA) return []
    return table.columns.filter((column) => !column.generated && definitions.some(({ definition }) => mentions(definition, column.name))).flatMap((column) => {
      const dated = !column.notNull && row[column.name] == null && /^(date|timestamp)/.test(column.type)
      const values = column.type === 'boolean' ? ['true', 'false'] : dated ? ['2026-01-01'] : [...(column.enumValues ?? []), ...allowedValues([...table.checks, ...definitions], column.name)]
      return [...new Set(values)].filter((value) => value !== row[column.name]).map((value) => ({
        condition: `${name.slice(name.indexOf('.') + 1)}의 ${column.name} 값이 ${value}일 때`,
        setup: `set local session_replication_role = replica; update ${tableSql(name)} set ${ident(column.name)} = ${literal(value)} where ${isA}; set local session_replication_role = origin; ${refresh}`,
      }))
    })
  })
  return states.slice(0, MAX_STATES)
}

export const mentions = (sql: string, name: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}_])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'u').test(sql)

const entry = (view: ViewInfo, actor: Actor, operation: Operation, labels: string[] = []) => ({ actor, operation, table: view.name, view: { labels } })

export function rowIs(table: TableInfo, row: Row): string | undefined {
  const names = table.primaryKey.length > 0 ? table.primaryKey : table.owner ? [table.owner.column] : []
  return names.length > 0 && names.every((name) => row[name] != null) ? names.map((name) => `${ident(name)}::text = ${literal(row[name]!)}`).join(' and ') : undefined
}

/** 같은 행이 여러 번 나오면 나온 횟수까지 비교한다. */
function without(rows: Row[], removed: Row[]): Row[] {
  const keyOf = (row: Row) => JSON.stringify(Object.values(row))
  const left = new Map<string, number>()
  for (const row of removed) left.set(keyOf(row), (left.get(keyOf(row)) ?? 0) + 1)
  return rows.filter((row) => {
    const count = left.get(keyOf(row)) ?? 0
    if (count > 0) left.set(keyOf(row), count - 1)
    return count === 0
  })
}

export interface Secret {
  value: string
  label: string
  /** 민감하지 않은 컬럼에도 같은 값이 있어, 컬럼 이름까지 맞아야 한다. */
  common: boolean
}

/** A의 민감한 값. 이름을 바꾸거나 JSON에 넣어도 찾도록 뷰의 컬럼 이름이 아니라 값으로 찾는다. */
export function secretsOf(catalog: Catalog, seeded: SeedResult): Secret[] {
  const secrets = new Map<string, string>([['a@example.test', '이메일'], ['010-0000-0001', '연락처']])
  const plain: string[] = [USER_A, USER_B]
  for (const { name } of catalog.tables) {
    const { rowA = {}, rowB = {} } = seeded.tables.get(name) ?? {}
    for (const [column, value] of Object.entries(rowA)) {
      const label = sensitiveLabel(column)
      if (value === null || value === rowB[column]) continue
      if (!label) plain.push(value)
      else if (value.length >= 6) secrets.set(value, label)
    }
  }
  return [...secrets].map(([value, label]) => ({ value, label, common: plain.some((other) => other.includes(value)) }))
}

export const labelsIn = (rows: Row[], secrets: Secret[]): string[] =>
  [...new Set(rows.flatMap((row) => Object.entries(row).flatMap(([column, text]) => secrets
    .filter(({ value, label, common }) => text?.includes(value) && (!common || sensitiveLabel(column) === label)).map(({ label }) => label))))]

/** 뷰가 읽는 사람의 권한을 따르게 하는 SQL. 연습용 DB에 적용해 새지 않고 본인 것은 그대로 보일 때만 준다. */
export async function fixView(db: PGlite, name: string, catalog: Catalog, seeded: SeedResult, tableAttacks: AttackResult[]): Promise<string | undefined> {
  const view = catalog.views?.find((v) => v.name === name)
  const owned = view?.uses.filter(({ kind, invoker }) => kind === 'v' && !invoker).map((used) => tableSql(used.name)) ?? []
  if (!view || owned.length === 0 || view.uses.some(({ kind }) => kind === 'm')) return undefined
  const sql = owned.map((target) => `alter view ${target} set (security_invoker = on);`).join('\n')
  try {
    await db.exec(sql)
    const { attacks } = await attackViews(db, { ...catalog, views: [{ ...view, uses: view.uses.map((used) => ({ ...used, invoker: true })) }] }, seeded, tableAttacks)
    const works = attacks.some((a) => a.actor === 'userA' && a.outcome === 'allowed') && !attacks.some((a) => a.actor !== 'userA' && a.outcome === 'allowed')
    return works ? sql : undefined
  } catch {
    return undefined
  } finally {
    await db.exec(owned.map((target) => `alter view ${target} set (security_invoker = off);`).join(' '))
  }
}
