import type { PGlite } from '@electric-sql/pglite'
import type { Catalog, TableInfo } from './catalog'
import { conditionsOf, privilegeSources, type Settled } from './privilege'
import { ownerRowGone, type Row, type SeedResult, unprivileged } from './seed'
import { type First, runAs } from './session'
import { ident, literal, tableSql } from './sql'
import type { AttackResult, Operation } from './types'

type Way = 'update' | 'insert'

/** B가 스스로 할 수 있는 권한 올리기 */
export interface Promotion {
  promoted: NonNullable<AttackResult['promoted']>
  /** 관리자로 미리 실행할 SQL */
  setup: string
  /** B가 공격 직전에 실행할 SQL */
  first: First
}

export interface Promotions {
  possible: Promotion[]
  /** 테이블 → 권한을 정하는 컬럼 중 B가 다른 값으로 바꿀 수 있는 것 */
  changeable: Map<string, Set<string>>
  /** B가 이미 통과하는 조건 */
  settled: Settled
}

const OPERATIONS: Operation[] = ['select', 'insert', 'update', 'delete']

/** 정책이 보는 값을 B가 자기 행에 넣을 수 있는지 B의 권한으로 해 본다. RLS, GRANT, 트리거가 모두 켜져 있다. */
export async function findPromotions(db: PGlite, catalog: Catalog, seeded: SeedResult): Promise<Promotions> {
  const tables = catalog.tables.filter((table) => seeded.tables.has(table.name))
  const all = tables.flatMap((table) => OPERATIONS.flatMap((operation) => privilegeSources(table, operation, catalog)))
  const found: Promotions = { possible: [], changeable: new Map(), settled: new Set() }
  if (all.length === 0) return found
  found.settled = await settledFor(db, tables)
  const sources = tables.flatMap((table) => OPERATIONS.flatMap((operation) => privilegeSources(table, operation, catalog, found.settled)))
  for (const table of catalog.tables) {
    const same = sources.filter((source) => source.table === table.name)
    const { rowA, rowB: row } = seeded.tables.get(table.name) ?? {}
    if (same.length === 0 || !rowA || !row || row[table.owner!.column] == null) continue
    const candidates = [...new Map(same.flatMap((s) => s.candidates).map((c) => [JSON.stringify(Object.entries(c).toSorted()), c])).values()]
    // 이미 통과하는 조건이 보는 컬럼도 권한을 정하므로, 고칠 때는 함께 막는다.
    const privileged = new Set(all.filter((source) => source.table === table.name).flatMap((s) => s.candidates.flatMap((c) => Object.keys(c))))
    // 조직을 만들어 소유자가 된 것처럼 이미 가진 권한으로 한 일은 권한을 올린 것이 아니다.
    const lowered = Object.fromEntries([...privileged].flatMap((name) => { const lowest = unprivileged(table, name, row[name]); return lowest === undefined ? [] : [[name, lowest]] }))
    const own = { db, table, row: { ...row, ...lowered }, lowered, other: rowA, automatic: seeded.automatic.has(table.name) }
    const open: Partial<Record<Way, Row[]>> = {}
    for (const way of ways(own)) {
      const done = await changes(own, way, candidates)
      if (done.length > 0) open[way] = done
    }
    const keep: Partial<Record<Way, string[]>> = {}
    for (const way of Object.keys(open) as Way[]) keep[way] = (await permitted(db, table, way)).filter((name) => !privileged.has(name))
    const seen = new Set<string>()
    for (const [by, rows] of Object.entries(open) as [Way, Row[]][])
      for (const values of rows) {
        const key = JSON.stringify(Object.entries(values).toSorted())
        if (seen.has(key)) continue
        seen.add(key)
        found.possible.push({ promoted: { table: table.name, values: values as Record<string, string>, by, keep }, ...plan(own, by, values) })
      }
    const changeable = new Set([...seen].flatMap((key) => (JSON.parse(key) as [string, string][]).map(([name]) => name)))
    for (const column of new Set(same.flatMap((s) => s.unclear))) if (await movable(own, column)) changeable.add(column)
    if (changeable.size > 0) found.changeable.set(table.name, changeable)
  }
  return found
}

/** 이 작업의 정책이 보는 값을 바꾸는 권한 올리기 */
export function promotionsFor(table: TableInfo, operation: Operation, catalog: Catalog, { possible, settled }: Promotions): Promotion[] {
  if (possible.length === 0) return []
  const sources = privilegeSources(table, operation, catalog, settled)
  return possible.filter(({ promoted }) => sources.some((source) => source.table === promoted.table &&
    source.candidates.some((candidate) => Object.entries(promoted.values).every(([name, value]) => candidate[name] === value))))
}

/** 회원이 바꿀 수 있는 값을 정책이 믿지만, 어떤 값을 넣어야 하는지 다 알지 못한 것 */
export function untestedPrivileges(table: TableInfo, operation: Operation, catalog: Catalog, { changeable, settled }: Omit<Promotions, 'possible'>): { table: string; columns: string[] }[] {
  if (changeable.size === 0) return []
  return privilegeSources(table, operation, catalog, settled).filter((source) => !source.complete).flatMap((source) => {
    const columns = [...new Set([...source.unclear, ...source.candidates.flatMap((c) => Object.keys(c))])].filter((name) => changeable.get(source.table)?.has(name))
    return columns.length > 0 ? [{ table: source.table, columns }] : []
  })
}

/** 행의 컬럼을 보는 조건은 행 없이 계산할 수 없어 오류가 나고, 통과하지 않은 것으로 남는다. */
async function settledFor(db: PGlite, tables: TableInfo[]): Promise<Settled> {
  const settled = new Set<string>()
  for (const condition of new Set(tables.flatMap((table) => OPERATIONS.flatMap((operation) => conditionsOf(table, operation))))) {
    const run = await runAs(db, 'userB', `select (${condition}) as ok`)
    if (run.ok && run.rows[0]?.ok === true) settled.add(condition)
  }
  return settled
}

interface Own {
  db: PGlite
  table: TableInfo
  /** B의 행. 권한 값은 lowered로 낮춘 뒤의 것이다. */
  row: Row
  lowered: Row
  /** A의 행 */
  other: Row
  /** 가입하면 행이 저절로 생긴다. 따로 추가할 수 없다. */
  automatic: boolean
}

/** 추가는 회원마다 한 행뿐인 테이블에서만 본다. 모임 구성원처럼 여러 행이면 스스로 들어가는 것이 정상일 수 있다. */
const ways = ({ table, automatic }: Own): Way[] =>
  !automatic && [table.primaryKey, ...table.uniques].some((key) => key.length === 1 && key[0] === table.owner!.column) ? ['update', 'insert'] : ['update']

/** 후보를 통째로 넣어 보고, 안 되면 컬럼 하나씩 넣어 되는 것만 모아 넣는다. */
async function changes(own: Own, way: Way, candidates: Row[]): Promise<Row[]> {
  const works = async (values: Row) => {
    const { setup, first } = plan(own, way, values)
    return Object.keys(values).length > 0 && (await runAs(own.db, 'userB', 'select 1', setup, undefined, { first })).ok
  }
  const done: Row[] = []
  const single = new Map<string, boolean>()
  for (const candidate of candidates) {
    const changed = Object.entries(candidate).filter(([name, value]) => way === 'insert' || own.row[name] !== value)
    // 이미 그 값이면 가입한 것만으로 얻는 권한이라 지금의 공격으로 이미 확인했다.
    if (!changed.some(([name, value]) => own.row[name] !== value)) continue
    if (await works(Object.fromEntries(changed))) {
      done.push(Object.fromEntries(changed))
      continue
    }
    if (changed.length < 2) continue
    for (const [name, value] of changed) {
      const key = `${name}=${value}`
      if (!single.has(key)) single.set(key, await works({ [name]: value }))
    }
    const rest = Object.fromEntries(changed.filter(([name, value]) => single.get(`${name}=${value}`)))
    if (await works(rest)) done.push(rest)
  }
  return done
}

/** B가 이미 가진 권한 값을 낮추는 SQL. 롤백할 트랜잭션 안에서만 실행한다. */
function lower({ table, row, lowered }: Own): string {
  const values = Object.entries(lowered)
  if (values.length === 0) return ''
  return `set local session_replication_role = replica; update ${tableSql(table.name)} set ${values.map(([name, value]) => `${ident(name)} = ${literal(value!)}`).join(', ')} where ${ident(table.owner!.column)}::text = ${literal(row[table.owner!.column]!)}; set local session_replication_role = origin;`
}

const isMine = ({ table, row }: Own) => `${ident(table.owner!.column)}::text = ${literal(row[table.owner!.column]!)}`

/** 요청이 성공해도 트리거가 값을 되돌릴 수 있으므로, 값이 실제로 들어갔는지 확인한다. */
function plan(own: Own, way: Way, values: Row): { setup: string; first: First } {
  const { table, row } = own
  const target = tableSql(table.name)
  const check = `select exists(select 1 from ${target} where ${[isMine(own), ...Object.entries(values).map(([name, value]) => `${ident(name)}::text = ${literal(value!)}`)].join(' and ')}) as ok`
  if (way === 'update')
    return { setup: lower(own), first: { sql: `update ${target} set ${Object.entries(values).map(([name, value]) => `${ident(name)} = ${literal(value!)}`).join(', ')} where ${isMine(own)}`, check } }
  const required = table.columns.filter((c) => !c.generated && row[c.name] != null && (c.name === table.owner!.column || (c.notNull && !c.hasDefault))).map((c) => [c.name, row[c.name]] as const)
  const input = Object.entries({ ...Object.fromEntries(required), ...values })
  return {
    setup: ownerRowGone(table, row[table.owner!.column]!),
    first: { sql: `insert into ${target} (${input.map(([name]) => ident(name)).join(', ')}) values (${input.map(([, value]) => literal(value!)).join(', ')})`, check },
  }
}

/** B가 자기 행의 이 컬럼을 A와 같은 값으로 바꿀 수 있는지 본다. 같은 값을 다시 적는 것은 바꾼 것이 아니다. */
async function movable(own: Own, column: string): Promise<boolean> {
  const value = own.other[column]
  if (value == null || value === own.row[column]) return false
  for (const way of ways(own)) {
    const { setup, first } = plan(own, way, { [column]: value })
    if ((await runAs(own.db, 'userB', 'select 1', setup, undefined, { first })).ok) return true
  }
  return false
}

export async function permitted(db: PGlite, table: TableInfo, privilege: 'select' | Way, role: 'anon' | 'authenticated' = 'authenticated'): Promise<string[]> {
  const { rows } = await db.query<{ name: string }>(
    `select attname as name from pg_attribute where attrelid = ${literal(tableSql(table.name))}::regclass and attnum > 0
       and not attisdropped and has_column_privilege('${role}', attrelid, attnum, '${privilege}') order by attnum`)
  return rows.map((row) => row.name)
}
