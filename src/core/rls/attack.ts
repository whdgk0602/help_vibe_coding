import type { PGlite } from '@electric-sql/pglite'
import type { Catalog, TableInfo } from './catalog'
import { clauseOf, openPolicies, rowCondition, stateFor } from './policy'
import { grantsPrivilege, removeRival, revokePrivilege, type Row, type SeedResult, type SeedTable } from './seed'
import { type RunResult, runAs } from './session'
import { ident, literal, tableSql } from './sql'
import { type Actor, type AttackResult, type Operation, USER_A, USER_B } from './types'

const ACTORS: Actor[] = ['anon', 'userB', 'userA']
const CHANGED_NOW = `xmin::text = (pg_current_xact_id()::text::bigint % 4294967296)::text`
const WITHOUT_FK = 'set local session_replication_role = replica;'

/**
 * 준비된 테이블을 모두 공격한다. only를 주면 그 테이블만 공격한다.
 * 회원들은 권한 명단에 없는 상태여야 한다. 명단 자체를 공격할 때만 노릴 대상으로 A의 행을 남겨 둔다.
 */
export async function attackAll(db: PGlite, catalog: Catalog, seeded: SeedResult, only?: string): Promise<AttackResult[]> {
  const results: AttackResult[] = []
  const attack = async (tables: TableInfo[]) => {
    for (const table of tables) {
      const rows = seeded.tables.get(table.name)
      if (rows && (!only || table.name === only)) results.push(...(await attackTable(db, table, rows)))
    }
  }
  await revokePrivilege(db, catalog, seeded, USER_B)
  await attack(catalog.tables.filter(grantsPrivilege))
  await revokePrivilege(db, catalog, seeded, USER_A)
  await attack(catalog.tables.filter((table) => !grantsPrivilege(table)))
  return results
}

/**
 * 비회원과 B는 A의 데이터를 노리고, A는 같은 작업을 본인 데이터에 한다.
 * blind 결과는 WHERE가 있으면 막히고 없으면 성공할 때만, condition 결과는 행이 특정 상태일 때만 성공하면 추가된다.
 */
export async function attackTable(db: PGlite, table: TableInfo, seed: SeedTable): Promise<AttackResult[]> {
  const results: AttackResult[] = []
  for (const actor of ACTORS) {
    const context: Context = { db, table, seed, actor, target: tableSql(table.name), whereA: matchRow(table, seed.rowA), setup: '' }
    for (const [operation, run] of Object.entries(OPERATIONS) as [Operation, Attempt][]) {
      const main = await run(context)
      results.push(...main)
      if (actor !== 'userA' && main.every((r) => r.outcome === 'blocked')) results.push(...(await conditional(context, operation, run)))
    }
  }
  return results
}

type Attempt = (context: Context) => Promise<AttackResult[]>
const OPERATIONS: Record<Operation, Attempt> = { select, insert, update, delete: remove }

/** 소유자를 보지 않는 정책이 행의 상태를 조건으로 걸었으면, A의 행을 그 상태로 바꾼 뒤 다시 시도한다. */
async function conditional(context: Context, operation: Operation, run: Attempt): Promise<AttackResult[]> {
  const { table, seed, target, whereA } = context
  for (const policy of openPolicies(table, operation)) {
    const condition = rowCondition(policy, operation)
    if (!condition) continue
    const state = stateFor(clauseOf(policy, operation)!, table)
    const names = Object.keys(state)
    if (names.length === 0) continue
    const rowA = { ...seed.rowA, ...state }
    const setup = `${WITHOUT_FK} update ${target} set ${names.map((name) => `${ident(name)} = ${value(state[name])}`).join(', ')} where ${whereA};
      set local session_replication_role = origin;`
    const results = await run({
      ...context, setup, whereA: matchRow(table, rowA), seed: { ...seed, rowA, insertAsA: { ...seed.insertAsA, ...state } },
    })
    const success = results.find((r) => r.outcome === 'allowed' && !r.blind)
    if (success) return [{ ...success, condition }]
  }
  return []
}

interface Context {
  db: PGlite
  table: TableInfo
  seed: SeedTable
  actor: Actor
  target: string
  whereA: string
  /** 공격 직전에 관리자로 실행할 SQL */
  setup: string
}

function matchRow(table: TableInfo, row: Row): string {
  const names = table.primaryKey.length > 0 ? table.primaryKey : table.columns.map((column) => column.name)
  return names.map((name) => table.primaryKey.length > 0
    ? `${ident(name)} = ${value(row[name])}`
    : `${ident(name)}::text is not distinct from ${value(row[name])}`).join(' and ')
}

const value = (text: string | null | undefined) => (text == null ? 'null' : literal(text))

function result(context: Context, operation: Operation, run: RunResult, hits: number): AttackResult {
  const base = { actor: context.actor, operation, table: context.table.name }
  if (run.ok) return { ...base, outcome: hits > 0 ? 'allowed' : 'blocked', affectedRows: hits }
  return { ...base, outcome: run.code === '42501' ? 'blocked' : 'error', affectedRows: 0, code: run.code, message: run.message }
}

async function permittedColumns({ db, table, actor }: Context, privilege: 'select' | 'update'): Promise<string[]> {
  const role = actor === 'anon' ? 'anon' : 'authenticated'
  const { rows } = await db.query<{ name: string }>(
    `select attname as name from pg_attribute where attrelid = ${literal(tableSql(table.name))}::regclass and attnum > 0
       and not attisdropped and has_column_privilege('${role}', attrelid, attnum, '${privilege}') order by attnum`)
  return rows.map((row) => row.name)
}

async function select(context: Context): Promise<AttackResult[]> {
  const columns = await permittedColumns(context, 'select')
  if (columns.length === 0)
    return [result(context, 'select', { ok: false, code: '42501', message: 'SELECT 권한이 없습니다' }, 0)]
  const run = await runAs(context.db, context.actor,
    `select ${columns.map((name) => `${ident(name)}::text as ${ident(name)}`).join(', ')} from ${context.target}`, context.setup)
  if (!run.ok) return [result(context, 'select', run, 0)]

  const { primaryKey, owner: ownerInfo } = context.table
  const owner = ownerInfo?.column
  const readable = (names: string[]) => names.length > 0 && names.every((name) => columns.includes(name))
  const identity = readable(primaryKey) ? primaryKey : owner && readable([owner]) ? [owner] : columns
  const readA = run.rows.some((row) => identity.every((name) => row[name] === context.seed.rowA[name]))
  return [{
    ...result(context, 'select', run, readA ? run.rows.length : 0),
    columns,
    rows: run.rows.slice(0, 5) as Row[],
    ...(owner && columns.includes(owner) ? { owners: new Set(run.rows.map((row) => row[owner])).size } : {}),
  }]
}

async function insert(context: Context): Promise<AttackResult[]> {
  const { db, table, actor, target, seed } = context
  const names = Object.keys(seed.insertAsA)
  const values = names.length === 0 ? 'default values'
    : `(${names.map(ident).join(', ')}) values (${names.map((name) => value(seed.insertAsA[name])).join(', ')})`
  // 트리거가 소유자를 바꿀 수 있으므로 A 명의의 행이 실제로 생겼는지 확인한다.
  const ownerA = table.owner && seed.rowA[table.owner.column]
  const ownedByA = table.owner && ownerA ? `${ident(table.owner.column)}::text = ${literal(ownerA)} and` : ''
  const run = await runAs(db, actor, `insert into ${target} ${values}`, removeRival(table, ownerA, seed.rowA),
    `select count(*)::int as n from ${target} where ${ownedByA} ${CHANGED_NOW}`)
  return [result(context, 'insert', run, run.ok ? Number(run.checked?.n ?? 0) : 0)]
}

async function update(context: Context): Promise<AttackResult[]> {
  const { db, table, actor, target, seed, whereA } = context
  const owner = table.owner?.column
  const permitted = await permittedColumns(context, 'update')
  const usable = table.columns.filter((column) => !column.generated && permitted.includes(column.name)).map((c) => c.name)
  const keys = [table.primaryKey, ...table.uniques].flat()
  const column = usable.find((name) => name !== owner && !keys.includes(name)) ?? usable.find((name) => name !== owner) ?? usable[0]
  if (!column) return [result(context, 'update', { ok: false, code: '42501', message: 'UPDATE 권한이 없습니다' }, 0)]

  let run = await runAs(db, actor, `update ${target} set ${ident(column)} = ${ident(column)} where ${whereA}`, context.setup)
  if (!run.ok && run.code === '42501' && actor === 'userB' && owner && usable.includes(owner)) {
    // WITH CHECK가 소유자를 요구해도 행을 자기 것으로 바꾸면 통과할 수 있다.
    const steal = await runAs(db, actor, `update ${target} set ${ident(owner)} = ${value(seed.rowB[owner])} where ${whereA}`,
      context.setup + (removeRival(table, seed.rowB[owner], seed.rowB) ?? ''))
    if (steal.ok ? steal.affected > 0 : steal.code !== '42501') run = steal
  }
  const main = result(context, 'update', run, run.ok ? run.affected : 0)
  if (main.outcome !== 'blocked' || actor === 'userA') return [main]

  const blind = await runAs(db, actor, `update ${target} set ${ident(column)} = ${value(seed.rowB[column])}`, context.setup,
    `select count(*)::int as n from ${target} where ${whereA.replace(`${ident(column)}::text is not distinct from ${value(seed.rowA[column])}`, 'true')} and ${CHANGED_NOW}`)
  return withBlind(main, blind, (checked) => Number(checked?.n) > 0)
}

async function remove(context: Context): Promise<AttackResult[]> {
  const { db, actor, target, whereA } = context
  const attempt = async (sql: string, check?: string) => {
    const run = await runAs(db, actor, sql, context.setup, check)
    // 다른 테이블이 참조해서 실패했다면 외래 키만 끄고 다시 본다. RLS는 그대로 적용된다.
    return !run.ok && (run.code === '23503' || run.code === '23001') ? runAs(db, actor, sql, context.setup + WITHOUT_FK, check) : run
  }
  const run = await attempt(`delete from ${target} where ${whereA}`)
  const main = result(context, 'delete', run, run.ok ? run.affected : 0)
  if (main.outcome !== 'blocked' || actor === 'userA') return [main]

  const blind = await attempt(`delete from ${target}`, `select count(*)::int as n from ${target} where ${whereA}`)
  return withBlind(main, blind, (checked) => Number(checked?.n) === 0)
}

function withBlind(main: AttackResult, run: RunResult, hitA: (checked?: Record<string, unknown>) => boolean): AttackResult[] {
  if (!run.ok || run.affected === 0 || !hitA(run.checked)) return [main]
  const { code: _code, message: _message, ...base } = main
  return [main, { ...base, outcome: 'allowed', affectedRows: run.affected, blind: true }]
}
