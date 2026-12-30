import { type Catalog, type Column, partiesOf, type Policy, type TableInfo } from './catalog'
import { tablesBehind } from './join'
import { clauseOf, policiesFor } from './policy'
import { type Row, type SeedResult, valueFor } from './seed'
import { ident, literal, tableSql } from './sql'
import { type AttackResult, USER_A, USER_B } from './types'

/** B를 A와 같은 방에 둔 채 A의 이름으로 추가해 보는 방법 */
export interface Roommate {
  roommate: NonNullable<AttackResult['roommate']>
  /** 관리자로 미리 실행할 SQL */
  setup: string
  /** 추가할 값 중 바꿀 것 */
  values: Row
}

/** 글을 쓴 사람을 적는 컬럼. 예약이나 업무처럼 상대를 적어 만드는 것이 정상인 컬럼은 넣지 않는다. */
const AUTHOR = /^(sender|author|writer|from_?user|created_?by|posted_?by)/i

/**
 * 추가 정책이 방에 있는지만 확인하면, 대화 상대가 내 이름으로 글을 넣을 수 있다.
 * 같은 행의 상대, 부모 행의 상대, 부모의 참여자 명단 순서로 B를 넣는다. A는 방에 그대로 둔다.
 * 자기 주문에 남의 이름으로 후기를 쓰는 것처럼, B의 부모 행을 가리키며 쓴 사람만 A로 적어 보기도 한다.
 */
export function roommatesFor(table: TableInfo, catalog: Catalog, seeded: SeedResult): Roommate[] {
  const row = seeded.tables.get(table.name)
  const parties = partiesOf(table, catalog.tables)
  const author = parties.find((name) => AUTHOR.test(name))
  if (!row || !author) return []
  const columnOf = (at: TableInfo, name: string) => at.columns.find((column) => column.name === name)!
  const [a, b] = [USER_A, USER_B].map((user) => (column: Column) => valueFor(column, seeded, user)) as [ValueOf, ValueOf]
  const mine = a(columnOf(table, author))
  if (mine == null) return []

  const found: Roommate[] = parties.filter((name) => name !== author).flatMap((name) => {
    const other = b(columnOf(table, name))
    return other == null ? [] : [{ roommate: { column: author }, setup: '', values: { [author]: mine, [name]: other } }]
  })

  const behind = tablesBehind(table, 'insert', catalog)
  for (const column of table.columns) {
    const at = row.insertAsA[column.name]
    const parent = column.fk && !parties.includes(column.name) ? catalog.tables.find((t) => t.name === column.fk!.table) : undefined
    if (!parent || at == null) continue
    const add = (target: TableInfo, set: Row, where: string) => found.push({
      roommate: { column: author, parent: parent.name }, values: { [author]: mine },
      setup: `set local session_replication_role = replica; update ${tableSql(target.name)} set ${Object.entries(set).map(([name, to]) => `${ident(name)} = ${literal(to!)}`).join(', ')} where ${where}; set local session_replication_role = origin;`,
    })
    if (behind.has(parent.name)) {
      const own = parent.owner && seeded.tables.get(parent.name)?.rowB[column.fk!.column]
      if (own != null && own !== at) found.push({ roommate: { column: author, parent: parent.name, own: true }, setup: '', values: { [author]: mine, [column.name]: own } })
      const inside = partiesOf(parent, catalog.tables).map((name) => columnOf(parent, name))
      const rowA = seeded.tables.get(parent.name)?.rowA
      for (const seat of inside) {
        const other = b(seat)
        if (other != null && inside.some((kept) => kept !== seat && rowA?.[kept.name] != null && rowA[kept.name] === a(kept)))
          add(parent, { [seat.name]: other }, `${ident(column.fk!.column)}::text = ${literal(at)}`)
      }
    }
    for (const list of catalog.tables) {
      const rowB = seeded.tables.get(list.name)?.rowB
      const owner = list.owner?.column
      if (list === table || !behind.has(list.name) || !owner || rowB?.[owner] == null) continue
      for (const seat of list.columns)
        if (seat.name !== owner && seat.fk?.table === parent.name && seat.fk.column === column.fk!.column)
          add(list, { [seat.name]: at }, `${ident(owner)}::text = ${literal(rowB[owner])}`)
    }
  }
  return found
}

type ValueOf = (column: Column) => string | null | undefined

/** 추가 정책마다 쓴 사람이 본인인지 확인하는 조건을 더한다. 수정에도 쓰는 정책은 바꾸면 다른 기능이 막힐 수 있어 안내만 한다. */
export function guardAuthor({ column }: NonNullable<AttackResult['roommate']>, table: TableInfo): { sql?: string; guidance: string } {
  const type = table.columns.find((c) => c.name === column)
  const via = table.owner?.column === column ? table.owner.via : undefined
  const check = via
    ? `${ident(column)} in (select ${ident(via.column)} from ${tableSql(via.table)} where ${ident(via.owner)} = (select auth.uid()))`
    : `${ident(column)} = (select auth.uid())${type?.type === 'uuid' ? '' : '::text'}`
  const policies = policiesFor(table, 'insert').filter((policy) => policy.permissive)
  const guidance = `추가 정책이 쓴 사람을 확인하지 않습니다. ${column} 컬럼이 본인인지 확인하는 조건(${check})을 더하세요.`
  if (policies.length === 0 || policies.some((policy) => policy.command !== 'insert')) return { guidance }
  const alter = (policy: Policy) => `alter policy ${ident(policy.name)} on ${tableSql(table.name)}\n  with check (${check} and (${clauseOf(policy, 'insert')}));`
  return { sql: policies.map(alter).join('\n'), guidance: `${guidance} 관리자나 서버 대신 다른 회원의 글을 넣어 주는 기능이 있다면 적용 전에 확인하세요.` }
}
