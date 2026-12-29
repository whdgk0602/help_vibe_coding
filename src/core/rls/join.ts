import type { PGlite } from '@electric-sql/pglite'
import type { Catalog, Column, TableInfo } from './catalog'
import { clauseOf, policiesFor } from './policy'
import { privilegeSources, readSources } from './privilege'
import { ownerRowGone, type Row, type SeedResult } from './seed'
import { type First, runAs } from './session'
import { ident, literal, tableSql } from './sql'
import type { AttackResult, Operation } from './types'

/** B가 스스로 A와 같은 조직에 들어가는 방법 */
export interface Join {
  joined: NonNullable<AttackResult['joined']>
  /** 관리자로 미리 실행할 SQL */
  setup: string
  /** B가 공격 직전에 실행할 SQL */
  first: First
}

const OPERATIONS: Operation[] = ['select', 'insert', 'update', 'delete']
const MAX_VALUES = 8

/** 정책이 보는 구성원 테이블마다, B의 권한으로 A의 조직에 들어가 본다. RLS, GRANT, 트리거가 모두 켜져 있다. */
export async function findJoins(db: PGlite, catalog: Catalog, seeded: SeedResult): Promise<Join[]> {
  const tables = catalog.tables.filter((table) => seeded.tables.has(table.name))
  const used = new Set(tables.flatMap((table) => OPERATIONS.flatMap((operation) => [...tablesBehind(table, operation, catalog)])))
  const joins: Join[] = []
  for (const table of tables) {
    const { rowA, rowB } = seeded.tables.get(table.name)!
    if (!used.has(table.name) || !table.owner || rowB[table.owner.column] == null) continue
    const parents = table.columns.filter((column) => pointsToParent(column, table) && rowA[column.name] != null && rowA[column.name] !== rowB[column.name])
    if (parents.length === 0) continue
    const candidates = tables.flatMap((other) => OPERATIONS.flatMap((operation) => privilegeSources(other, operation, catalog)))
      .filter((source) => source.table === table.name).flatMap((source) => source.candidates)
    const defaults = await defaultsOf(db, table, new Set(candidates.flatMap((values) => Object.keys(values))))
    for (const parent of parents) {
      const found: Join[] = []
      for (const by of ['insert', 'update'] as const)
        for (const values of valuesFor(table, candidates, by === 'insert' ? defaults : rowB)) {
          const { setup, first } = plan(table, rowB, by, { ...values, [parent.name]: rowA[parent.name]! }, seeded.automatic.has(table.name))
          if (!(await runAs(db, 'userB', 'select 1', setup, undefined, { first })).ok) continue
          const raised = Object.entries(values).some(([name, value]) => defaults[name] != null && defaults[name] !== value)
          found.push({ joined: { table: table.name, parent: parent.fk!.table, column: parent.name, by, values: values as Record<string, string>, raised, visible: false }, setup, first })
        }
      if (found.length === 0) continue
      const visible = await sees(db, parent.fk!, rowA[parent.name]!)
      // 권한을 적지 않고도 열리는지를 먼저 본다.
      joins.push(...found.toSorted((a, b) => Number(a.joined.raised) - Number(b.joined.raised)).map((join) => ({ ...join, joined: { ...join.joined, visible } })))
    }
  }
  return joins
}

/** 이 작업의 정책이 보는 구성원 테이블에 들어가는 방법 */
export function joinsFor(table: TableInfo, operation: Operation, catalog: Catalog, joins: Join[]): Join[] {
  if (joins.length === 0) return []
  const behind = tablesBehind(table, operation, catalog)
  return joins.filter(({ joined }) => behind.has(joined.table))
}

/** 정책이 보는 테이블. 정책 안에서 읽는 테이블에도 읽기 정책이 적용되므로 그것까지 따라간다. */
export function tablesBehind(table: TableInfo, operation: Operation, catalog: Catalog): Set<string> {
  const found = new Set<string>()
  const follow = (at: TableInfo, of: Operation) => {
    for (const policy of policiesFor(at, of))
      for (const clause of new Set([clauseOf(policy, of), of === 'update' ? policy.check : null]))
        for (const { relations } of clause ? readSources(clause, catalog) : [])
          for (const name of relations.values()) {
            const next = found.has(name) ? undefined : catalog.tables.find((t) => t.name === name)
            if (!next) continue
            found.add(name)
            follow(next, 'select')
          }
  }
  follow(table, operation)
  // 수정과 삭제는 읽을 수 있는 행에만 된다.
  if (operation === 'update' || operation === 'delete') follow(table, 'select')
  return found
}

const pointsToParent = (column: Column, table: TableInfo) =>
  column.fk && !column.generated && column.name !== table.owner!.column && column.fk.table !== 'auth.users' && column.fk.table !== table.owner!.via?.table

/** 함께 적어 볼 값. 이미 그 값인 컬럼은 적지 않는다. */
function valuesFor(table: TableInfo, candidates: Row[], already: Row): Row[] {
  const fixed = new Set([table.owner!.column, ...table.primaryKey, ...table.columns.filter((c) => c.fk || c.generated).map((c) => c.name)])
  const all = candidates.map((values) => Object.fromEntries(Object.entries(values).filter(([name, value]) => !fixed.has(name) && value !== null && already[name] !== value)))
  const unique = new Map(all.filter((values) => Object.keys(values).length > 0).map((values) => [JSON.stringify(Object.entries(values).toSorted()), values]))
  return [{}, ...[...unique.values()].slice(0, MAX_VALUES)]
}

/** 아무것도 적지 않으면 들어가는 값. 계산할 수 없으면 없는 것으로 둔다. */
async function defaultsOf(db: PGlite, table: TableInfo, names: Set<string>): Promise<Row> {
  const { rows } = await db.query<{ name: string; value: string }>(
    `select attname as name, pg_get_expr(adbin, adrelid) as value from pg_attrdef join pg_attribute on attrelid = adrelid and attnum = adnum
     where adrelid = ${literal(tableSql(table.name))}::regclass`)
  const defaults: Row = {}
  for (const { name, value } of rows.filter((row) => names.has(row.name))) {
    try {
      defaults[name] = (await db.query<{ value: string | null }>(`select (${value})::text as value`)).rows[0]!.value
    } catch { /* 기본값을 모르면 회원이 권한을 적은 것인지 알 수 없다. */ }
  }
  return defaults
}

async function sees(db: PGlite, { table, column }: NonNullable<Column['fk']>, value: string): Promise<boolean> {
  const run = await runAs(db, 'userB', `select 1 from ${tableSql(table)} where ${ident(column)}::text = ${literal(value)}`)
  return run.ok && run.rows.length > 0
}

/** 요청이 성공해도 트리거가 값을 되돌릴 수 있으므로, 실제로 들어갔는지 확인한다. */
function plan(table: TableInfo, row: Row, by: 'insert' | 'update', values: Row, automatic: boolean): { setup: string; first: First } {
  const owner = table.owner!.column
  const target = tableSql(table.name)
  const mine = `${ident(owner)}::text = ${literal(row[owner]!)}`
  const equal = ([name, value]: [string, string | null]) => `${ident(name)}::text = ${literal(value!)}`
  const check = `select exists(select 1 from ${target} where ${[mine, ...Object.entries(values).map(equal)].join(' and ')}) as ok`
  if (by === 'update')
    return { setup: '', first: { sql: `update ${target} set ${Object.entries(values).map(([name, value]) => `${ident(name)} = ${literal(value!)}`).join(', ')} where ${mine}`, check } }
  const required = table.columns.filter((c) => !c.generated && row[c.name] != null && (c.name === owner || (c.notNull && !c.hasDefault))).map((c) => [c.name, row[c.name]] as const)
  const input = Object.entries({ ...Object.fromEntries(required), ...values })
  return {
    // 아직 아무 데도 속하지 않은 회원으로 시험한다. 가입하면 저절로 생기는 행은 그대로 둔다.
    setup: automatic ? '' : ownerRowGone(table, row[owner]!),
    first: { sql: `insert into ${target} (${input.map(([name]) => ident(name)).join(', ')}) values (${input.map(([, value]) => literal(value!)).join(', ')})`, check },
  }
}

/** 스스로 들어가지 못하게 막는 방법. 앱마다 초대, 결제, 관리자 확인으로 달라 SQL은 만들지 않는다. */
export function guardJoin({ table, parent, column, by, values }: NonNullable<AttackResult['joined']>): string {
  const [member, organization] = [table, parent].map((name) => name.slice(name.indexOf('.') + 1))
  const names = Object.keys(values).join(', ')
  return [
    by === 'insert' ? `${member}의 추가 정책이 자기 이름인지만 확인하지 않게 하세요. 초대나 결제처럼 들어갈 자격이 있는지, 그 ${organization}의 관리자가 추가하는지 함께 확인해야 합니다.`
      : `${member}의 ${column} 값을 회원이 바꾸지 못하게 하세요.`,
    names && `${names} 값은 회원이 정하지 못하게 하세요.`,
  ].filter(Boolean).join(' ')
}
