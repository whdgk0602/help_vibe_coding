import type { PGlite } from '@electric-sql/pglite'
import type { Count } from './migrate'
import type { Catalog, Check, Column, TableInfo } from './catalog'
import { sensitiveLabel } from './catalog'
import { satisfy } from './satisfy'
import { ident, literal, tableSql } from './sql'
import { USER_A, USER_B } from './types'

/** 값은 모두 텍스트. PostgreSQL이 컬럼 타입으로 변환한다. */
export type Row = Record<string, string | null>

export interface SeedTable {
  rowA: Row
  rowB: Row
  /** A 명의로 새로 추가할 수 있음이 확인된 값. 기본값에 맡기는 컬럼은 빠져 있다. */
  insertAsA: Row
  /** 테스트 데이터를 만들려고 더한 회원과 그 회원의 행을 가리키는 값. 결과를 셀 때 뺀다. */
  others: Set<string>
  /** 주문마다 결제가 하나인 테이블처럼 A와 B의 행이 있으면 더 추가할 수 없을 때, 그 행을 지우는 SQL */
  makeRoom?: string
}

export interface SeedResult {
  tables: Map<string, SeedTable>
  /** 테이블 → 실패 이유 */
  failed: Map<string, string>
  /** 가입만 해도 회원의 행이 생기는 테이블 */
  automatic: Set<string>
  others: Set<string>
}

const MAX_ATTEMPTS = 10

/** 사용자 A와 B를 만들고 테이블마다 각자의 행을 하나씩 준비한다. */
export async function seed(db: PGlite, catalog: Catalog, onCount?: Count): Promise<SeedResult> {
  await createUsers(db)
  const result: SeedResult = { tables: new Map(), failed: new Map(), automatic: new Set(), others: new Set() }
  for (const [i, table] of sortByDependency(catalog.tables).entries()) {
    onCount?.(i + 1, catalog.tables.length)
    try {
      await seedTable(db, table, result)
    } catch (error) {
      result.tables.delete(table.name)
      if (!(await seedWithOthers(db, table, result, catalog)) && !(await seedSolved(db, table, result, catalog))) result.failed.set(table.name, (error as Error).message)
    }
  }
  await refreshRows(db, catalog, result)
  return result
}

async function seedTable(db: PGlite, table: TableInfo, result: SeedResult, fixed: Record<string, Row> = {}, solve = false) {
  const fixedFor = async (user: string, n: number) => (solve ? solvedInput(db, table, result, user, n, fixed[user]) : fixed[user])
  const rowA = await prepareRow(db, table, result, USER_A, await fixedFor(USER_A, 1))
  const rowB = await prepareRow(db, table, result, USER_B, await fixedFor(USER_B, 2))
  const { others } = result
  result.tables.set(table.name, { rowA, rowB, insertAsA: {}, others })
  const rival = removeRival(table, ownerValue(table, result, USER_A), rowA)
  let makeRoom: string | undefined
  const third = await fixedFor(USER_A, 3)
  const probe = await insertRow(db, table, result, USER_A, 3, third, rival).catch((error: SeedError) => {
    if (error.code !== '23505') throw error
    makeRoom = removeRows(table, [rowA, rowB])
    return insertRow(db, table, result, USER_A, 3, third, makeRoom)
  })
  result.tables.set(table.name, { rowA, rowB, insertAsA: probe.input, others, ...(makeRoom && { makeRoom }) })
}

/**
 * 보낸 사람과 받는 사람처럼 서로 달라야 하는 회원이 있으면 주인만 A와 B로 두고 나머지는 다른 회원으로 채운다.
 * 작은 쪽을 먼저 적게 하는 테이블도 있어, id가 A와 B보다 큰 회원과 작은 회원을 차례로 쓴다.
 */
async function seedWithOthers(db: PGlite, table: TableInfo, result: SeedResult, catalog: Catalog, solve = false): Promise<boolean> {
  const columns = secondParties(solve ? throughLinks(table) : table, catalog)
  if (columns.length === 0) return false
  for (const variant of ['9001', '7001']) {
    try {
      const fixed: Record<string, Row> = { [USER_A]: {}, [USER_B]: {} }
      for (const [i, column] of columns.entries())
        for (const [j, user] of [USER_A, USER_B].entries()) {
          const n = 20 + i * 2 + j
          const other = `00000000-0000-4000-${variant}-${String(n).padStart(12, '0')}`
          fixed[user]![column.name] = await otherValue(db, column, other, n, result, catalog)
          if (solve) Object.assign(fixed[user]!, await othersLink(db, table, column, fixed[user]![column.name]!, other, n, result, catalog))
        }
      await seedTable(db, table, result, fixed, solve)
      return true
    } catch {
      result.tables.delete(table.name)
    }
  }
  return false
}

/** 평소 값으로 만들지 못한 테이블에만 쓴다. CHECK에 맞는 값을 DB에 물어 고르고, 묶은 외래 키는 한 행에서 함께 가져온다. */
async function seedSolved(db: PGlite, table: TableInfo, result: SeedResult, catalog: Catalog): Promise<boolean> {
  try {
    await seedTable(db, table, result, {}, true)
    return true
  } catch {
    result.tables.delete(table.name)
    return seedWithOthers(db, table, result, catalog, true)
  }
}

/** 묶은 외래 키로만 다른 테이블을 가리키는 컬럼도 외래 키로 본다. */
const throughLinks = (table: TableInfo): TableInfo => ({
  ...table,
  columns: table.columns.map((column) => {
    const link = column.fk ? undefined : table.links?.find(({ columns }) => columns.includes(column.name))
    return link ? { ...column, fk: { table: link.target, column: link.targets[link.columns.indexOf(column.name)]! } } : column
  }),
})

/** 상품과 판매자를 함께 가리키는 외래 키에서 판매자가 다른 회원이면, 그 회원의 상품을 만들어 함께 적는다. */
async function othersLink(db: PGlite, table: TableInfo, column: Column, value: string | null, other: string, n: number, result: SeedResult, catalog: Catalog): Promise<Row> {
  for (const { target, columns, targets } of table.links ?? []) {
    const parent = catalog.tables.find((t) => t.name === target)
    if (!parent || !columns.includes(column.name) || columns.includes(table.owner?.column ?? '')) continue
    const row = await prepareRow(db, parent, result, other, undefined, n)
    if (row[targets[columns.indexOf(column.name)]!] === value) return Object.fromEntries(columns.map((name, i) => [name, row[targets[i]!]!]))
  }
  return {}
}

async function solvedInput(db: PGlite, table: TableInfo, result: SeedResult, user: string, n: number, fixed: Row | undefined): Promise<Row> {
  const chosen: Row = { ...fixed }
  const owner = ownerValue(table, result, user)
  const mine: Row = table.owner && owner != null ? { [table.owner.column]: owner } : {}
  for (const { target, columns, targets } of table.links ?? []) {
    const parent = result.tables.get(target)?.[user === USER_A ? 'rowA' : 'rowB']
    const values = parent && Object.fromEntries(columns.map((name, i) => [name, parent[targets[i]!]!]))
    // 이미 정한 회원이나 부모와 어긋나면 쓰지 않는다.
    if (values && Object.entries(values).every(([name, value]) => value != null && (({ ...mine, ...chosen })[name] ?? value) === value)) Object.assign(chosen, values)
  }
  const known: Row = { ...mine, ...chosen }
  for (const column of table.columns) {
    const value = column.fk && !(column.name in known) ? valueFor(column, result, user) : undefined
    if (value != null) known[column.name] = value
  }
  const usual = (column: Column) => [...allowedValues(table.checks, column.name), ...valuesFor(column, n)]
  return { ...chosen, ...(await satisfy(db, table, usual, known, n)) }
}

/** 주인이나 앞선 컬럼과 같은 테이블을 가리켜, 그대로 두면 같은 값이 들어가는 외래 키 */
function secondParties(table: TableInfo, catalog: Catalog): Column[] {
  const root = ({ fk }: Column, depth = 0): string => {
    const next = catalog.tables.find((t) => t.name === fk!.table)?.columns.find((c) => c.name === fk!.column)
    return next?.fk && depth < 10 ? root(next, depth + 1) : fk!.table
  }
  const owner = table.columns.find((column) => column.name === table.owner?.column)
  const seen = new Set(owner?.fk ? [root(owner)] : [])
  return table.columns.filter((column) => {
    if (!column.fk || column === owner || column.generated) return false
    const at = root(column)
    const second = seen.has(at)
    seen.add(at)
    return second
  })
}

/** 다른 회원의 id나, 그 회원이 가진 행의 값 */
async function otherValue(db: PGlite, { fk }: Column, user: string, n: number, result: SeedResult, catalog: Catalog): Promise<string | null> {
  await createUsers(db, [{ id: user, key: `other${n}`, n }])
  result.others.add(user)
  if (fk!.table === 'auth.users') return user
  const row = await prepareRow(db, catalog.tables.find((t) => t.name === fk!.table)!, result, user, undefined, n)
  if (row[fk!.column] != null) result.others.add(row[fk!.column]!)
  return row[fk!.column]!
}

/** 뒤에 넣은 행의 트리거가 앞의 행을 바꿨을 수 있으므로 마지막 상태를 다시 읽는다. */
async function refreshRows(db: PGlite, catalog: Catalog, result: SeedResult) {
  for (const table of catalog.tables) {
    const seeded = result.tables.get(table.name)
    const keys = table.primaryKey.length > 0 ? table.primaryKey : table.owner ? [table.owner.column] : []
    if (!seeded || keys.length === 0) continue
    for (const key of ['rowA', 'rowB'] as const) {
      const where = keys.map((name) => `${ident(name)}::text = ${sqlValue(seeded[key][name]!)}`).join(' and ')
      const { rows } = await db.query<Row>(`select ${textColumns(table)} from ${tableSql(table.name)} where ${where} limit 1`)
      if (rows[0]) seeded[key] = rows[0]
    }
  }
}

/**
 * 새 행과 키가 겹칠 기존 행을 지우는 SQL. 지우지 않으면 정책이 열려 있어도 중복 키 오류가 난다.
 * 소유자가 있으면 1인 1행 테이블에서 그 소유자의 행을, 없으면(연결·설정 테이블) 주어진 행을 지운다.
 * 관리자 권한으로, 롤백할 트랜잭션 안에서만 실행한다.
 */
export function removeRival(table: TableInfo, ownerValue: string | null | undefined, row: Row): string | undefined {
  const owner = table.owner?.column
  if (!owner) {
    return removeRows(table, [row])
  }
  if ( ownerValue == null || ![table.primaryKey, ...table.uniques].some((key) => key.includes(owner))) return undefined
  return withoutTriggers(`delete from ${tableSql(table.name)} where ${ident(owner)} = ${literal(ownerValue)};`)
}

/** 키가 같은 행을 지우는 SQL. 롤백할 트랜잭션 안에서만 실행한다. */
function removeRows(table: TableInfo, rows: Row[]): string | undefined {
  const keys = rows.flatMap((row) => [table.primaryKey, ...table.uniques].filter((key) => key.length > 0 && key.every((name) => row[name] != null))
    .map((key) => `(${key.map((name) => `${ident(name)} = ${literal(row[name]!)}`).join(' and ')})`))
  return keys.length === 0 ? undefined : withoutTriggers(`delete from ${tableSql(table.name)} where ${[...new Set(keys)].join(' or ')};`)
}

const withoutTriggers = (sql: string) =>
  `set local session_replication_role = replica; ${sql} set local session_replication_role = origin;`

/** 회원의 행을 없앤 상태로 만드는 SQL. 롤백할 트랜잭션 안에서만 실행한다. */
export const ownerRowGone = (table: TableInfo, value: string) =>
  withoutTriggers(`delete from ${tableSql(table.name)} where ${ident(table.owner!.column)} = ${literal(value)};`)

/** 회원을 이 행의 당사자에서 뺀다. 받는 사람이라서 되는 일을 가려낸다. */
export const partyGone = (table: TableInfo, columns: string[], where: string) =>
  withoutTriggers(`update ${tableSql(table.name)} set ${columns.map((name) => `${ident(name)} = '99999999-0000-4000-8000-000000000000'`).join(', ')} where ${where};`)

/** admin_users, staff처럼 명단에 있는 것만으로 권한이 생기는 테이블 */
export function grantsPrivilege(table: TableInfo): boolean {
  const name = table.name.replace(/^public\./, '').replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase()
  return table.owner !== null &&
    /(^|_)(admin|administrator|superuser|staff|moderator|manager|operator)(s|_users?|_members?|_accounts?|_profiles?)?$/.test(name)
}

/** 회원을 명단에서 빼는 SQL. 롤백할 트랜잭션 안에서만 실행한다. */
export function leaveRoster(table: TableInfo, seeded: SeedResult, user: string): string {
  const value = ownerValue(table, seeded, user)
  return value == null ? '' : ownerRowGone(table, value)
}

class SeedError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message)
  }
}

const TESTERS = [{ id: USER_A, key: 'a', n: 1 }, { id: USER_B, key: 'b', n: 2 }]

async function createUsers(db: PGlite, users = TESTERS) {
  const user = ({ id, key, n }: (typeof TESTERS)[number]) => {
    const meta = { name: `test-${key}`, full_name: `test-${key}`, username: `test_${key}`, user_name: `test_${key}` }
    return `(${literal(id)}, '${key}@example.test', '010-0000-${String(n).padStart(4, '0')}', ${literal(JSON.stringify(meta))})`
  }
  const sql = `insert into auth.users(id, email, phone, raw_user_meta_data) values ${users.map(user).join(', ')}
    on conflict (id) do nothing;`
  try {
    await db.exec(sql)
  } catch {
    // 가입 트리거가 실패하는 프로젝트. 트리거 없이 사용자만 만든다.
    await db.exec(`begin; set local session_replication_role = replica; ${sql} commit;`)
  }
}

function sortByDependency(tables: TableInfo[]): TableInfo[] {
  const byName = new Map(tables.map((table) => [table.name, table]))
  const sorted = new Set<TableInfo>()
  const visit = (table: TableInfo, path: Set<TableInfo>) => {
    if (sorted.has(table) || path.has(table)) return
    path.add(table)
    // 필수 외래 키를 먼저 따라가야 순환에서 비워 둘 수 있는 쪽이 뒤로 밀린다.
    for (const required of [true, false])
      for (const column of table.columns) {
        const parent = column.fk && column.notNull === required ? byName.get(column.fk.table) : undefined
        if (parent && (required || !dependsOn(parent, table, byName))) visit(parent, path)
      }
    for (const { target } of table.links ?? []) {
      const parent = byName.get(target)
      if (parent && !dependsOn(parent, table, byName)) visit(parent, path)
    }
    path.delete(table)
    sorted.add(table)
  }
  for (const table of tables) visit(table, new Set())
  return [...sorted]
}

function dependsOn(from: TableInfo, target: TableInfo, byName: Map<string, TableInfo>, seen = new Set<TableInfo>()): boolean {
  if (from === target) return true
  if (seen.has(from)) return false
  seen.add(from)
  return from.columns.some((column) => {
    const parent = column.fk && column.notNull ? byName.get(column.fk.table) : undefined
    return parent ? dependsOn(parent, target, byName, seen) : false
  })
}

/** 소유자 컬럼에 들어갈 값. 보통 회원 id이고, 별도 id를 쓰는 프로필을 거치면 그 프로필의 id */
function ownerValue(table: TableInfo, done: SeedResult, user: string): string | null | undefined {
  if (!table.owner?.via) return user
  const parent = done.tables.get(table.owner.via.table)
  return parent && (user === USER_A ? parent.rowA : parent.rowB)[table.owner.via.column]
}

async function prepareRow(db: PGlite, table: TableInfo, done: SeedResult, user: string, fixed?: Row, n = user === USER_A ? 1 : 2): Promise<Row> {
  const owner = ownerValue(table, done, user)
  if (table.owner && owner != null) {
    const existing = await db.query<Row>(
      `select ${textColumns(table)} from ${tableSql(table.name)} where ${ident(table.owner.column)}::text = ${literal(owner)} limit 1`)
    if (existing.rows[0]) {
      if (user === USER_B) done.automatic.add(table.name)
      return existing.rows[0]
    }
  }
  try {
    return (await insertRow(db, table, done, user, n, fixed)).row
  } catch (error) {
    // 설정처럼 한 줄만 들어가는 테이블은 주인이 없으므로 이미 있는 행을 함께 쓴다.
    if (table.owner || (error as SeedError).code !== '23505') throw error
    const existing = await db.query<Row>(`select ${textColumns(table)} from ${tableSql(table.name)} limit 1`)
    if (!existing.rows[0]) throw error
    return existing.rows[0]
  }
}

const textColumns = (table: TableInfo) =>
  table.columns.map((column) => `${ident(column.name)}::text as ${ident(column.name)}`).join(', ')

/** 값을 바꿔 가며 INSERT한다. setup이 있으면(undefined 포함) 시험만 하고 롤백한다. */
async function insertRow(
  db: PGlite, table: TableInfo, done: SeedResult, user: string, n: number, fixed: Row | undefined, ...probe: [setup?: string]
): Promise<{ row: Row; input: Row }> {
  const isProbe = probe.length > 0
  let lastError = new SeedError('')
  for (const onlyRequired of [false, true]) {
    const variants = new Map<string, number>()
    let serial = n
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const input = { ...buildInput(table, done, user, serial, variants, onlyRequired), ...fixed }
      const names = Object.keys(input)
      const target = names.length === 0 ? 'default values'
        : `(${names.map(ident).join(', ')}) values (${names.map((name) => sqlValue(input[name]!)).join(', ')})`
      await db.exec('begin')
      try {
        if (probe[0]) await db.exec(probe[0])
        const inserted = await db.query<Row>(`insert into ${tableSql(table.name)} ${target} returning ${textColumns(table)}`)
        const row = inserted.rows[0]
        if (!row) throw new Error('트리거가 행 추가를 취소했습니다')
        await db.exec(isProbe ? 'rollback' : 'commit')
        return { row, input }
      } catch (error) {
        await db.exec('rollback')
        const e = error as { code?: string; message: string; constraint?: string }
        lastError = new SeedError(e.message, e.code)
        if (e.code === '23505') serial += 10
        else if (e.code === '23514') {
          const check = table.checks.find(({ name }) => name === e.constraint)?.definition ?? ''
          const failed = table.columns.filter((column) => mentions(check, column.name))
          for (const { name } of failed.length > 0 ? failed : table.columns) variants.set(name, (variants.get(name) ?? 0) + 1)
        } else break
      }
    }
  }
  throw lastError
}

const sqlValue = (value: string | null) => (value === null ? 'null' : literal(value))

function mentions(check: string, column: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegex(column)}(?![\\p{L}\\p{N}_])`, 'u').test(check)
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function buildInput(
  table: TableInfo, done: SeedResult, user: string, n: number, variants: Map<string, number>, onlyRequired: boolean,
): Row {
  const input: Row = {}
  for (const column of table.columns) {
    if (column.generated) continue
    if (column.name === table.owner?.column && !table.owner.via) {
      input[column.name] = user
      continue
    }
    if (column.hasDefault) continue
    const required = column.notNull || table.primaryKey.includes(column.name)
    if (onlyRequired && !required && !sensitiveLabel(column.name)) continue
    // deleted_at, archived_at 같은 컬럼을 채우면 평범한 상태의 행이 아니게 된다.
    if (!required && /^(date|time)/.test(column.type)) continue
    if (column.fk) {
      const value = valueFor(column, done, user)
      if (value !== undefined) input[column.name] = value
      else if (required) throw new Error(`참조하는 테이블 ${column.fk.table}에 테스트 데이터를 만들지 못했습니다`)
      continue
    }
    // jsonb_typeof(x) = 'array'의 'array'처럼 JSON이 아닌 비교 값은 넣을 값이 아니다.
    const allowed = allowedValues(table.checks, column.name).filter((value) => !/^jsonb?$/.test(column.type) || isJson(value))
    const candidates = [...allowed, ...valuesFor(column, n)]
    if (candidates.length > 0) input[column.name] = candidates[(variants.get(column.name) ?? 0) % candidates.length]!
    else if (required) throw new Error(`${column.name} 컬럼의 타입(${column.type})을 지원하지 않습니다`)
  }
  return input
}

function isJson(text: string): boolean {
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

/** 회원이 이 외래 키에 적을 값 */
export function valueFor(column: Column, done: SeedResult, user: string): string | null | undefined {
  const { table, column: target } = column.fk!
  if (table === 'auth.users') return target === 'id' ? user : undefined
  const parent = done.tables.get(table)
  return parent && (user === USER_A ? parent.rowA : parent.rowB)[target]
}

/** CHECK (x IN (...))와 x = 'a' OR x = 'b'에서 허용된 값을 꺼낸다. */
export function allowedValues(checks: Check[], column: string): string[] {
  const name = `(?:"${escapeRegex(column)}"|(?<![\\w"])${escapeRegex(column)})\\)?(?:::[a-z ]+)?`
  const values: string[] = []
  for (const { definition: check } of checks) {
    const list = new RegExp(`${name}\\s*=\\s*ANY\\s*\\(+ARRAY\\[(.*?)\\]`, 's').exec(check)?.[1]
    if (list) for (const match of list.matchAll(/'((?:[^']|'')*)'|(-?\d+(?:\.\d+)?)/g)) values.push(match[1] ?? match[2]!)
    for (const match of check.matchAll(new RegExp(`${name}\\s*=\\s*'((?:[^']|'')*)'`, 'g'))) values.push(match[1]!)
  }
  return leastPrivilegedFirst(values.map((value) => value.replaceAll("''", "'")))
}

const PRIVILEGED = /admin|owner|super|root|moderator|manager|staff|editor|관리|운영/i

/** 권한이 있어 보이는 값이면, 대신 쓸 수 있는 권한 없는 값. 없으면 undefined */
export function unprivileged(table: TableInfo, column: string, value: string | null | undefined): string | undefined {
  if (value == null || !PRIVILEGED.test(value)) return undefined
  const all = leastPrivilegedFirst(table.columns.find(({ name }) => name === column)?.enumValues ?? allowedValues(table.checks, column))
  // 모두 권한 이름이면 staff처럼 맡은 범위가 좁은 쪽을 고른다.
  const lowest = all.find((other) => !PRIVILEGED.test(other)) ?? all.find((other) => /staff|editor/i.test(other))
  return lowest === value ? undefined : lowest
}

/** 테스트 회원이 관리자가 되면 정상적인 관리자 정책이 뚫린 것처럼 보인다. */
function leastPrivilegedFirst(values: string[]): string[] {
  const rank = (value: string) => (PRIVILEGED.test(value) ? 1 : 0)
  return [...values].sort((a, b) => rank(a) - rank(b))
}

/** 타입별 후보값. 실제 값으로 오해하지 않게 가짜임이 분명한 값만 쓴다. */
function valuesFor(column: Column, n: number): string[] {
  if (column.enumValues) return leastPrivilegedFirst(column.enumValues)
  const type = column.type.toLowerCase()
  if (type.endsWith('[]')) return ['{}']
  const day = String((n % 27) + 1).padStart(2, '0')
  if (/^(small|big)?int|^integer/.test(type)) return [n, 0, n + 10, n + 100, n + 1000].map(String)
  if (/^(numeric|decimal|real|double)/.test(type)) return [String(n), '0', `0.${n}`, String(n + 10), String(n + 100)]
  if (type === 'boolean') return ['false', 'true']
  if (type === 'date' || type.startsWith('timestamp')) {
    const dates = [`2000-01-${day}`, `2099-01-${day}`]
    return /expir|until|(^|_)end|due|valid_to/i.test(column.name) ? dates.reverse() : dates
  }
  if (type.startsWith('time')) return ['09:00:00']
  if (/^(ts|tstz|date)range/.test(type)) return [`[2026-01-${day},2026-02-${day})`]
  if (/^(int4|int8|num)range/.test(type)) return [`[${n},${n + 10})`]
  if (type === 'point') return [`(${n},${n})`]
  if (type.startsWith('interval')) return ['1 day']
  if (type === 'json' || type === 'jsonb') return ['{}', '[]']
  if (type === 'uuid') return [`00000000-0000-4000-9000-${String(n).padStart(12, '0')}`]
  // 0으로만 채우면 코사인 거리를 구할 수 없다.
  const embedding = /^(?:.+\.)?"?(vector|halfvec|sparsevec)"?(?:\((\d+)\))?$/.exec(type)
  if (embedding) {
    const size = Number(embedding[2] ?? 3)
    return [embedding[1] === 'sparsevec' ? `{1:1}/${size}` : `[1${',0'.repeat(size - 1)}]`]
  }
  if (type === 'inet' || type === 'cidr') return [`192.0.2.${n % 250}`]
  if (type === 'bytea') return ['\\x00']
  const limit = /^(?:character varying|character|bpchar)\((\d+)\)/.exec(type)?.[1]
  if (limit || /^(text|character|citext|varchar|bpchar|name)/.test(type)) {
    const named = namedText(column.name, n)
    const general = [`test-${n}`, `test-${n}-abcdefghijklmn`, `user${n}@example.test`, `https://example.test/${n}`,
      `010-0000-${String(n).padStart(4, '0')}`, `test_${n}`, String(n), `#00000${n % 10}`]
    const max = limit ? Number(limit) : Infinity
    return [...named, ...general].map((value) => (value.length > max ? `${n}${value}`.slice(0, max) : value))
  }
  return []
}

function namedText(name: string, n: number): string[] {
  const label = sensitiveLabel(name)
  if (label === '이메일') return [`${n === 1 ? 'a' : n === 2 ? 'b' : `test${n}`}@example.test`]
  if (label === '연락처') return [`010-0000-${String(n).padStart(4, '0')}`]
  return /(url|link|website|avatar|image)$/i.test(name) ? [`https://example.test/${n}`] : []
}
