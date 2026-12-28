import type { Catalog, TableInfo } from './catalog'
import { clauseOf, policiesFor, splitAt, stateFor, unwrap, withoutLogin } from './policy'
import { asksWho, readSources, requiresOwner, type Source, valuesIn } from './privilege'
import type { Row } from './seed'
import type { Operation } from './types'

/** 공격할 행이 외래 키로 가리키는 행의 상태 */
export interface ParentChange {
  /** 공격할 행의 컬럼부터 차례로 따라가는 외래 키 */
  path: { column: string; table: string; target: string }[]
  values: Row
  /** 같은 CHECK에 나와 함께 채워야 할 수 있는, 비워 둘 수 있는 날짜 */
  dates: Row
}

export interface ParentState {
  changes: ParentChange[]
  /** 함께 맞춰야 하는, 공격할 행 자신의 상태 */
  own: Row
}

export interface ParentStates {
  states: ParentState[]
  /** 회원을 확인하지 않지만, 어떤 상태여야 열리는지 몰라 시험하지 못하는 식 */
  untested: string[]
}

const MAX_STATES = 8
const MAX_DEPTH = 2

/** 정책이 부모 행의 상태를 볼 때, 열릴 만한 상태를 찾는다. 실제로 열리는지는 공격으로 확인한다. */
export function parentStates(table: TableInfo, operation: Operation, catalog: Catalog): ParentStates {
  const all = policiesFor(table, operation).flatMap((policy) => {
    const clause = clauseOf(policy, operation)
    if (clause === null) return []
    const check = operation === 'update' && policy.check && policy.check !== clause ? policy.check : ''
    return splitAt(unwrap(clause), 'or').map((branch) => statesOf(unwrap(branch), check, table, catalog))
  })
  const states = unique(all.flatMap((found) => found.states))
  const untested = [...new Set(all.flatMap((found) => found.untested))]
  return { states: states.slice(0, MAX_STATES), untested: states.length > MAX_STATES && untested.length === 0 ? all.flatMap((f) => (f.states.length > 0 ? [f.clause] : [])).slice(0, 1) : untested }
}

/** 두 작업의 조건을 함께 맞춘 상태. 같은 값을 다르게 요구하면 앞의 것을 따른다. */
export function bothStates(a: ParentState, b: ParentState): ParentState {
  const changes = new Map([...b.changes, ...a.changes].map((change) => [keyOf(change), change]))
  for (const change of b.changes) changes.set(keyOf(change), { ...change, values: { ...change.values, ...a.changes.find((c) => keyOf(c) === keyOf(change))?.values } })
  return { changes: [...changes.values()], own: { ...b.own, ...a.own } }
}

export const unique = (states: ParentState[]) => [...new Map(states.map((state) => [JSON.stringify(state), state])).values()]
const keyOf = ({ path }: ParentChange) => path.map(({ column }) => column).join('.')

function statesOf(clause: string, check: string, table: TableInfo, catalog: Catalog): ParentStates & { clause: string } {
  const none = { states: [], untested: [], clause }
  if (requiresOwner(clause, table)) return none
  const own = readSources(clause, catalog, table)
  const sources = [...own, ...(check ? readSources(check, catalog, table) : [])]
  const parents = mentioned(sources, catalog).filter((parent) => parent !== table)
  if (parents.length === 0) return none
  // 정책 안에서 읽는 부모에는 부모의 읽기 정책도 적용된다.
  for (const parent of parents) {
    if (!parent.rlsEnabled) continue
    const visible = policiesFor(parent, 'select').flatMap((policy) => (policy.using ? splitAt(unwrap(policy.using), 'or') : []))
      .map((branch) => readSources(unwrap(branch), catalog, parent)).filter((read) => !confirmsMember(read)).flat()
    sources.push(...visible)
    for (const next of mentioned(visible, catalog)) if (next !== table && !parents.includes(next)) parents.push(next)
  }

  const paths = pathsFrom(table, catalog)
  const mine = stateOf(sources, table)
  let unknown = mine.unknown
  let states: ParentState[] = mine.options.map((values) => ({ changes: [], own: values }))
  for (const parent of parents) {
    const { options, unknown: missing } = stateOf(sources, parent)
    const to = paths.filter((path) => path.at(-1)!.table === parent.name)
    if (missing || to.length === 0) unknown = true
    if (to.length > 0) states = states.flatMap((state) => options.map((values) => ({ ...state, changes: Object.keys(values).length > 0 ? [...state.changes, ...to.map((path) => ({ path, values, dates: datesFor(parent, values) }))] : state.changes }))).slice(0, MAX_STATES + 1)
  }
  return { states: states.filter(({ changes }) => changes.length > 0), untested: unknown && !confirmsMember(own) ? [clause] : [], clause }
}

const confirmsMember = (sources: Source[]) => sources.some(({ text }) => asksWho(withoutLogin(text)))

const mentioned = (sources: Source[], catalog: Catalog) =>
  catalog.tables.filter(({ name }) => sources.some(({ relations }) => [...relations].some(([alias, to]) => alias !== '' && to === name)))

/** 값을 바꿔도 누구의 행인지, 무엇과 연결됐는지는 달라지지 않는 컬럼만 바꾼다. */
function stateOf(sources: Source[], table: TableInfo): { options: Row[]; unknown: boolean } {
  const keys = new Set([...table.primaryKey, ...table.uniques.flat(), ...table.columns.filter((c) => c.fk || c.generated).map((c) => c.name), ...(table.owner ? [table.owner.column] : [])])
  const { candidates, unclear } = valuesIn(sources, table)
  const free = (row: Row): Row => Object.fromEntries(Object.entries(row).filter(([name]) => !keys.has(name)))
  // 날짜와 null 비교는 값이 식에 그대로 나오지 않는다.
  const read: Row = Object.assign({}, ...sources.map((source) => stateFor(columnsOnly(source, table), table)))
  const filled = free(Object.fromEntries(Object.entries(read).filter(([name, value]) => value === null || (unclear.includes(name) && isTime(table, name)))))
  return {
    options: [...new Map((candidates.length > 0 ? candidates : [{}]).map((row) => ({ ...filled, ...free(row) })).map((row) => [JSON.stringify(row), row])).values()],
    unknown: unclear.some((name) => !keys.has(name) && !(name in filled)),
  }
}

/** 바꾸는 컬럼과 같은 CHECK에 나오는, 비워 둘 수 있는 날짜 */
function datesFor(table: TableInfo, values: Row): Row {
  const checks = table.checks.filter(({ definition }) => Object.keys(values).some((name) => definition.includes(name)))
  return Object.fromEntries(table.columns.filter((c) => !c.notNull && /^(date|timestamp)/.test(c.type) && checks.some(({ definition }) => definition.includes(c.name))).map((c) => [c.name, '2000-01-01']))
}

const isTime = (table: TableInfo, name: string) => /^(date|timestamp)/.test(table.columns.find((column) => column.name === name)?.type ?? '')

/** 이 테이블의 컬럼만 앞의 별칭을 떼어, 다른 테이블의 같은 이름과 섞이지 않게 한다. */
function columnsOnly({ text, relations, isFunction }: Source, table: TableInfo): string {
  if (![...relations.values()].includes(table.name)) return ''
  const bare = relations.has('') ? relations.get('') === table.name : isFunction
  return text.replace(/'(?:[^']|'')*'|(?:("[^"]+"|[\p{L}_][\p{L}\p{N}_$]*)\s*\.\s*)?("[^"]+"|[\p{L}_][\p{L}\p{N}_$]*)/gu, (all: string, alias?: string, name?: string) => {
    if (!name || !table.columns.some((column) => column.name === name.replaceAll('"', ''))) return all
    const mine = alias ? relations.get(alias.startsWith('"') ? alias.slice(1, -1) : alias.toLowerCase()) === table.name : bare
    return mine ? name : `_.${name}`
  })
}

/** 외래 키를 두 단계까지 따라간 길 */
export function pathsFrom(table: TableInfo, catalog: Catalog): ParentChange['path'][] {
  const follow = (from: TableInfo, path: ParentChange['path']): ParentChange['path'][] => from.columns.flatMap((column) => {
    const next = column.fk && catalog.tables.find((t) => t.name === column.fk!.table)
    if (!next || next === table || path.some((step) => step.table === next.name)) return []
    const longer = [...path, { column: column.name, table: next.name, target: column.fk!.column }]
    return [longer, ...(longer.length < MAX_DEPTH ? follow(next, longer) : [])]
  })
  return follow(table, [])
}
