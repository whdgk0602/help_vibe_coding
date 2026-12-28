import type { Catalog, TableInfo } from './catalog'
import { pathsFrom } from './parent'
import { clauseOf, policiesFor, splitAt, unwrap } from './policy'
import { asksWho, privilegeSources, readSources, requiresOwner, type Source } from './privilege'
import type { Row, SeedResult } from './seed'
import { ident, literal } from './sql'
import type { Operation } from './types'

/** B가 A와 다른 조직에 들어 있는 구성원 테이블 */
export interface Membership {
  table: string
  /** 공격할 행과 구성원 테이블이 함께 가리키는 테이블 */
  organization: string
  /** 구성원 테이블에서 조직을 가리키는 컬럼 */
  column: string
  /** A의 행이 속한 조직의 값. B가 여기에도 들어 있으면 시험할 수 없다. */
  targets: string[]
  /** 구성원 테이블에서 B의 행을 찾는 식 */
  mine: string
  /** 정책이 요구하는 역할. B가 자기 조직에서 가질 수 있는 값으로 넣어 본다. */
  roles: Row[]
  /** 정책이 조직을 비교하려 했는지. 그런데도 열리면 의도와 다르게 동작한 것이다. */
  compares: boolean
}

const NAME = String.raw`(?:"[^"]+"|[\p{L}_][\p{L}\p{N}_$]*)`

/** 정책이 회원의 소속을 확인하는 테이블 중, B가 A의 행과 다른 조직에 들어 있는 것 */
export function membershipsFor(table: TableInfo, operation: Operation, catalog: Catalog, seeded: SeedResult): Membership[] {
  const own = branchesOf(table, operation, catalog)
  // 수정과 삭제는 읽을 수 있는 행에만 된다.
  const read = operation === 'update' || operation === 'delete' ? branchesOf(table, 'select', catalog) : []
  if (own.length + read.length === 0) return []
  const privileges = privilegeSources(table, operation, catalog)
  return catalog.tables.flatMap((member): Membership[] => {
    const row = seeded.tables.get(member.name)?.rowB
    const using = [own, read].map((all) => all.filter(({ sources }) => sources.some((source) => mentions(source, member)))).find((all) => all.length > 0)
    if (!member.owner || row?.[member.owner.column] == null || !using || !using.some(({ sources }) => sources.some(({ text }) => asksWho(text)))) return []

    const shared = organizationsOf(table, member, catalog, seeded)
    // 하나라도 같은 조직이면 정상적으로 접근할 수 있는 회원일 수 있다.
    if (shared.length === 0 || shared.some(({ column, values, unknown }) => unknown || row[column] == null || values.length === 0 || values.includes(row[column]))) return []
    const compared = shared.find((organization) => using.every((branch) => compares(branch, member, organization, catalog)))
    const { name, column, values } = compared ?? shared[0]!

    const fixed = new Set([member.owner.column, ...member.columns.filter((c) => c.fk || c.generated).map((c) => c.name),
      ...[member.primaryKey, ...member.uniques].filter((key) => key.length === 1).flat()])
    const roles = (privileges.find((source) => source.table === member.name)?.candidates ?? [])
      .map((values): Row => Object.fromEntries(Object.entries(values).filter(([name, value]) => !fixed.has(name) && row[name] !== value)))
      .filter((values) => Object.keys(values).length > 0)
    return [{ table: member.name, organization: name, column, targets: values, mine: `${ident(member.owner.column)}::text = ${literal(row[member.owner.column]!)}`, compares: compared !== undefined,
      roles: [...new Map(roles.map((values) => [JSON.stringify(values), values])).values()] }]
  })
}

interface Branch {
  clause: string
  sources: Source[]
}

/** 자기 행이 아니어도 통과할 수 있는 갈래 */
const branchesOf = (table: TableInfo, operation: Operation, catalog: Catalog): Branch[] =>
  policiesFor(table, operation).flatMap((policy) => {
    const clause = clauseOf(policy, operation)
    return clause === null ? [] : splitAt(unwrap(clause), 'or').map(unwrap).filter((branch) => !requiresOwner(branch, table))
      .map((branch) => ({ clause: branch, sources: readSources(branch, catalog) }))
  })

const mentions = ({ relations }: Source, table: TableInfo) => [...relations.values()].includes(table.name)

interface Shared {
  name: string
  column: string
  /** 공격할 행에서 조직을 가리키는 컬럼들 */
  from: string[]
  /** 구성원 테이블의 컬럼과 비교할, A의 행이 속한 조직의 값 */
  values: string[]
  /** A의 행이 어느 조직에 속하는지 끝까지 따라가지 못했다. */
  unknown: boolean
}

function organizationsOf(table: TableInfo, member: TableInfo, catalog: Catalog, seeded: SeedResult): Shared[] {
  const rows = seeded.tables.get(table.name)
  if (!rows) return []
  const paths = pathsFrom(table, catalog)
  return member.columns.flatMap((column): Shared[] => {
    if (!column.fk || column.name === member.owner!.column || column.fk.table === 'auth.users' || column.fk.table === member.owner!.via?.table) return []
    const { table: name, column: target } = column.fk
    // 트리거가 넣은 값을 바꿀 수 있어, 실제 행의 값과 새로 추가할 값을 모두 본다.
    const found = name === table.name ? [{ from: target, value: rows.rowA[target], unknown: false }] : paths.filter((path) => path.at(-1)!.table === name).flatMap((path) => [rows.rowA, rows.insertAsA].map((row) => {
      let value = row[path[0]!.column]
      if (value == null) return { from: path[0]!.column, value: undefined, unknown: false }
      let at = path[0]!
      for (const step of [...path.slice(1), { column: target, table: '', target: '' }]) {
        if (step.column === at.target) { at = step; continue }
        const parent = seeded.tables.get(at.table)?.rowA
        value = parent && value != null && parent[at.target] === value ? parent[step.column] : undefined
        at = step
      }
      return { from: path[0]!.column, value, unknown: value == null }
    }))
    if (found.length === 0) return []
    return [{ name, column: column.name, from: found.map(({ from }) => from), values: [...new Set(found.flatMap(({ value }) => value ?? []))], unknown: found.some(({ unknown }) => unknown) }]
  })
}

/** 구성원의 조직 컬럼을 쓰거나 함수에 공격할 행의 조직을 넘긴다. 다른 길이 or로 열려 있으면 일부러 허용한 것일 수 있다. */
function compares({ clause, sources }: Branch, member: TableInfo, { column, from }: Shared, catalog: Catalog): boolean {
  const used = sources.filter((source) => mentions(source, member))
  if (used.some(({ masked }) => /\bor\b/i.test(masked))) return false
  const at = new RegExp(String.raw`(?<![\p{L}\p{N}_"'.$])(?:(${NAME})\s*\.\s*)?"?${escape(column)}"?(?![\p{L}\p{N}_"$]|\s*\()`, 'giu')
  return used.some(({ masked, relations, isFunction }) => [...masked.matchAll(at)].some(([, alias]) =>
    alias ? relations.get(alias.startsWith('"') ? alias.slice(1, -1) : alias.toLowerCase()) === member.name : isFunction)) ||
    catalog.functions.some(({ shortName }) => [...clause.matchAll(new RegExp(String.raw`(?<![\p{L}\p{N}_$])"?${escape(shortName)}"?\s*\(((?:[^()]|\([^()]*\))*)\)`, 'giu'))]
      .some(([, passed]) => from.some((name) => new RegExp(String.raw`(?<![\p{L}\p{N}_$])${escape(name)}(?![\p{L}\p{N}_$])`, 'iu').test(passed!))))
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
