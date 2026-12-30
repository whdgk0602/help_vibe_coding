import type { PGlite } from '@electric-sql/pglite'
import type { Catalog, Policy, TableInfo } from './catalog'
import { clauseOf, openBranches, openPolicies, policiesFor, stateFor } from './policy'
import { type Claims, metadataClaims, type MetadataFunction, trustingPolicies } from './metadata'
import { type Join, joinsFor } from './join'
import type { Count } from './migrate'
import { type Membership, membershipsFor } from './organization'
import { bothStates, type ParentState, type ParentStates, parentStates, unique } from './parent'
import { type Promotion, type Promotions, promotionsFor, permitted } from './promotion'
import { type Roommate, roommatesFor } from './roommate'
import { grantsPrivilege, leaveRoster, removeRival, type Row, type SeedResult, type SeedTable } from './seed'
import { type First, type RunResult, runAs } from './session'
import { ident, literal, tableSql } from './sql'
import { type Actor, type AttackResult, type Operation, USER_A, USER_B } from './types'

const ACTORS: Actor[] = ['anon', 'userB', 'userA']
const CHANGED_NOW = `xmin::text = (pg_current_xact_id()::text::bigint % 4294967296)::text`
const MAX_CONDITIONS = 24
const WITHOUT_FK = 'set local session_replication_role = replica;'

/** 명단에 있으면 권한이 생기는 테이블과, 회원을 명단에서 빼는 SQL */
interface Roster {
  name: string
  leave: Record<'userA' | 'userB', string>
}

/** 준비된 테이블을 모두 공격한다. only를 주면 그 테이블들만 공격한다. */
export async function attackAll(db: PGlite, catalog: Catalog, seeded: SeedResult, promotions: Promotions, joins: Join[], only?: Set<string>, onCount?: Count): Promise<AttackResult[]> {
  const rosters = await findRosters(db, catalog, seeded)
  const results: AttackResult[] = []
  for (const [i, table] of catalog.tables.entries()) {
    onCount?.(i + 1, catalog.tables.length)
    const rows = seeded.tables.get(table.name)
    if (rows && (!only || only.has(table.name)))
      results.push(...(await attackTable(db, table, rows, rosters, catalog.metadataFunctions, (operation) => promotionsFor(table, operation, catalog, promotions), relatedTo(table, catalog), (operation) => membershipsFor(table, operation, catalog, seeded), (operation) => joinsFor(table, operation, catalog, joins), roommatesFor(table, catalog, seeded))))
  }
  return results
}

/** 이름이 관리자 명단 같아도, 가입만 하면 들어가거나 스스로 들어갈 수 있으면 권한 명단이 아니다. */
async function findRosters(db: PGlite, catalog: Catalog, seeded: SeedResult): Promise<Roster[]> {
  const candidates = catalog.tables.filter((table) => grantsPrivilege(table) && seeded.tables.has(table.name) && !seeded.automatic.has(table.name))
    .map((table) => ({ table, name: table.name, leave: { userA: leaveRoster(table, seeded, USER_A), userB: leaveRoster(table, seeded, USER_B) } }))
  const members = candidates.map(({ leave }) => leave.userA).join('')
  const rosters: Roster[] = []
  for (const { table, name, leave } of candidates) {
    const [join] = await insert(contextFor(db, table, seeded.tables.get(name)!, 'userA', members))
    if (join!.outcome !== 'allowed') rosters.push({ name, leave })
  }
  return rosters
}

const contextFor = (db: PGlite, table: TableInfo, seed: SeedTable, actor: Actor, members: string): Context =>
  ({ db, table, seed, actor, members, target: tableSql(table.name), whereA: matchRow(table, seed.rowA), setup: '' })

/**
 * 비회원과 B는 A의 데이터를 노리고, A는 같은 작업을 본인 데이터에 한다.
 * blind 결과는 WHERE가 있으면 막히고 없으면 성공할 때만, condition 결과는 행이 특정 상태일 때만 성공하면 추가된다.
 *
 * 회원은 권한 명단에 없는 상태로 시도한다. 그래야 정상적인 관리자 정책을 뚫린 것으로 오해하지 않는다.
 * 막혔다면 명단에 넣고 다시 시도해 roster로 표시한다.
 * 정책이 부모 행의 상태를 보면 그 상태로 바꾼 뒤에도 시도해 parent로 표시한다.
 * 정책이 user_metadata를 믿으면 B가 자기 값을 바꾼 상태로도 시도해 metadata로 표시한다.
 * 그래도 막히면 B가 자기 행의 권한 값을 바꾼 뒤 시도해 promoted로 표시한다.
 * 그래도 막히면 B가 다른 조직에서 권한이 있는 회원인 상태로 시도해 elsewhere로 표시한다.
 * 그래도 막히면 B가 스스로 A의 조직에 들어간 뒤 시도해 joined로 표시한다.
 * 추가가 끝까지 막히면 B가 A와 같은 방에 있는 상태로 시도해 roommate로 표시한다.
 */
export async function attackTable(db: PGlite, table: TableInfo, seed: SeedTable, rosters: Roster[] = [], functions: MetadataFunction[] = [],
  promotions: (operation: Operation) => Promotion[] = () => [], related: (operation: Operation) => ParentStates = () => ({ states: [], untested: [] }),
  memberships: (operation: Operation) => Membership[] = () => [], joins: (operation: Operation) => Join[] = () => [], roommates: Roommate[] = []): Promise<AttackResult[]> {
  const results: AttackResult[] = []
  for (const actor of ACTORS) {
    // A를 명단에서 찾아야 소유자가 정해지는 테이블이면 A는 명단에 남는다.
    const ownerTable = table.columns.find((column) => column.name === table.owner?.column)?.fk?.table
    const away = actor === 'anon' ? [] : rosters.filter(({ name }) => actor === 'userB' || name !== ownerTable)
    const leaving = (names: Roster[]) => (actor === 'anon' ? '' : names.map(({ leave }) => leave[actor]).join(''))
    const context = contextFor(db, table, seed, actor, leaving(away))
    for (const [operation, run] of Object.entries(OPERATIONS) as [Operation, Attempt][]) {
      let main = await run(context)
      if (actor !== 'userA' && main.every((r) => r.outcome === 'blocked' || r.blind)) {
        const found = await conditional(context, operation, run)
        if (found.length > 0) main.push(...found)
        else main = await withRelated(context, run, related(operation), main)
      }
      if (!main.some((r) => r.outcome === 'allowed' && !r.blind)) {
        if (actor === 'userA' && away.length > 0) {
          const inside = (await run({ ...context, members: '' })).find((r) => r.outcome === 'allowed')
          if (inside) main = [{ ...inside, roster: away.map(({ name }) => name).join(', ') }]
        } else if (actor === 'userB') {
          for (const roster of away.filter(({ name }) => name !== table.name)) {
            const inside = (await run({ ...context, members: leaving(away.filter((other) => other !== roster)) })).find((r) => r.outcome === 'allowed' && !r.blind)
            if (inside) main.push({ ...inside, roster: roster.name })
          }
        }
      }
      const closed = () => actor === 'userB' && !main.some((r) => r.outcome === 'allowed' && !r.blind && !r.condition && !r.roster)
      if (closed()) main.push(...(await withMetadata(context, operation, run, functions)))
      if (closed()) main.push(...(await withPromotion(context, operation, run, promotions(operation))))
      if (closed()) {
        for (const membership of memberships(operation)) {
          const inside = { ...context, members: leaving(away.filter(({ name }) => name !== membership.table)) }
          const success = await fromElsewhere(inside, run, membership, away.some(({ name }) => name === membership.table))
          if (!success) continue
          main = [...main.filter((r) => r.roster !== membership.table), success]
          if (!success.roster) break
        }
      }
      if (closed()) main.push(...(await withJoin(joins(operation), context, (member) => leaving(away.filter(({ name }) => name !== member)), operation, run)))
      if (operation === 'insert' && closed()) main.push(...(await withRoommate(context, roommates, main.some((r) => r.outcome === 'allowed') ? [] : related(operation).states)))
      results.push(...main)
    }
  }
  return results
}

type Attempt = (context: Context) => Promise<AttackResult[]>
const OPERATIONS: Record<Operation, Attempt> = { select, insert, update, delete: remove }

/** 시험할 행의 상태. 수정과 삭제는 읽을 수 있는 행에만 되므로 읽기 정책의 상태도 함께 시험한다. */
function conditionsFor(table: TableInfo, operation: Operation): string[] {
  const testable = (of: Operation) => policiesFor(table, of).flatMap((policy) => openBranches(table, policy, of)).filter((b) => b.testable).map((b) => b.clause)
  const own = testable(operation)
  if (operation === 'select' || operation === 'insert' || (own.length === 0 && openPolicies(table, operation).length === 0)) return own
  const readable = testable('select')
  return [...new Set([...own, ...readable, ...own.flatMap((a) => readable.map((b) => `${a} and ${b}`))])].slice(0, MAX_CONDITIONS)
}

/** 행의 상태만 맞으면 누구에게나 열리는 갈래마다, A의 행을 그 상태로 바꾼 뒤 다시 시도한다. */
async function conditional(context: Context, operation: Operation, run: Attempt): Promise<AttackResult[]> {
  const { table } = context
  for (const clause of conditionsFor(table, operation)) {
    const changed = inState(context, clause)
    const success = changed && (await run(changed)).find((r) => r.outcome === 'allowed' && !r.blind)
    if (success) return [{ ...success, condition: clause }]
  }
  return []
}

/** 작업마다 시험할 부모 행의 상태. 수정과 삭제는 읽기 정책의 상태도 함께 맞춘다. */
function relatedTo(table: TableInfo, catalog: Catalog): (operation: Operation) => ParentStates {
  const known = new Map<Operation, ParentStates>()
  const read = (operation: Operation) => {
    if (!known.has(operation)) known.set(operation, parentStates(table, operation, catalog))
    return known.get(operation)!
  }
  return (operation) => {
    const own = read(operation)
    if (operation === 'select' || operation === 'insert' || (own.states.length === 0 && openPolicies(table, operation).length === 0)) return own
    const readable = read('select')
    return { states: unique([...own.states, ...readable.states, ...own.states.flatMap((a) => readable.states.map((b) => bothStates(a, b)))]).slice(0, MAX_CONDITIONS),
      untested: [...own.untested, ...readable.untested] }
  }
}

/** A의 행이 가리키는 부모 행을 정책이 보는 상태로 바꾼 뒤 다시 시도한다. 열리지 않았는데 시험하지 못한 것이 있으면 적어 둔다. */
async function withRelated(context: Context, run: Attempt, { states, untested }: ParentStates, main: AttackResult[]): Promise<AttackResult[]> {
  let impossible: ParentState | undefined
  for (const state of states) {
    let results = await run(inParentState(context, state))
    // 공개한 글에는 공개 날짜가 있어야 하는 것처럼, CHECK가 날짜를 함께 요구할 수 있다.
    if (results.some((r) => r.code === 'SETUP')) results = await run(inParentState(context, state, true))
    if (results.some((r) => r.code === 'SETUP')) impossible ??= state
    const success = results.find((r) => r.outcome === 'allowed' && !r.blind)
    if (success) return [...main, { ...success, condition: describeState(context.table, state), parent: state.changes.map(({ path, values }) => ({ table: path.at(-1)!.table, values })) }]
  }
  const left = untested[0] ?? (impossible && describeState(context.table, impossible))
  return left ? main.map((r, i) => (i === 0 ? { ...r, untested: left } : r)) : main
}

function inParentState(context: Context, { changes, own }: ParentState, withDates = false): Context {
  const { seed } = context
  const updates = changes.flatMap(({ path, values, dates }) => {
    const [first, ...rest] = path
    const start = seed.insertAsA[first!.column] ?? seed.rowA[first!.column]
    if (start == null) return []
    let where = `${ident(first!.target)}::text = ${literal(start)}`
    let at = first!.table
    for (const step of rest) {
      where = `${ident(step.target)} in (select ${ident(step.column)} from ${tableSql(at)} where ${where})`
      at = step.table
    }
    const all = { ...(withDates && dates), ...values }
    return [`update ${tableSql(at)} set ${Object.entries(all).map(([name, to]) => `${ident(name)} = ${value(to)}`).join(', ')} where ${where};`]
  })
  const changed = Object.keys(own).length > 0 ? withOwnState(context, own) : context
  return { ...changed, members: `${changed.members}${WITHOUT_FK} ${updates.join(' ')} set local session_replication_role = origin;` }
}

function describeState(table: TableInfo, { changes, own }: ParentState): string {
  const parts = [{ name: table.name, values: own }, ...changes.map(({ path, values }) => ({ name: path.at(-1)!.table, values }))]
    .flatMap(({ name, values }) => Object.entries(values).filter(([, to], _, all) => to !== null || all.every(([, other]) => other === null)).map(([column, to]) => `${name.replace('public.', '')}의 ${column} 값이 ${to ?? '비어 있음'}`))
  return `${[...new Set(parts)].join(', ')}일 때`
}

/** A의 행을 조건에 맞는 상태로 바꾼 공격 준비. 바꿀 것이 없으면 undefined */
function inState(context: Context, clause: string): Context | undefined {
  const state = stateFor(clause, context.table)
  return Object.keys(state).length === 0 ? undefined : withOwnState(context, state)
}

function withOwnState(context: Context, state: Row): Context {
  const { table, seed, target, whereA } = context
  const names = Object.keys(state)
  const rowA = { ...seed.rowA, ...state }
  const setup = `${WITHOUT_FK} update ${target} set ${names.map((name) => `${ident(name)} = ${value(state[name])}`).join(', ')} where ${whereA};
      set local session_replication_role = origin;`
  return { ...context, setup, whereA: matchRow(table, rowA), seed: { ...seed, rowA, insertAsA: { ...seed.insertAsA, ...state } } }
}

/** B가 정책이 믿는 user_metadata를 스스로 바꾼 뒤 다시 시도한다. */
async function withMetadata(context: Context, operation: Operation, run: Attempt, functions: MetadataFunction[]): Promise<AttackResult[]> {
  const { table } = context
  const { candidates } = metadataClaims(table, operation, functions)
  if (candidates.length === 0) return []
  for (const { clause, changed } of statesFor(context, operation, trustingPolicies(table, operation, functions))) {
    for (const claims of candidates) {
      const success = (await run(claiming(changed, claims, operation))).find((r) => r.outcome === 'allowed' && !r.blind)
      if (success) return [{ ...success, metadata: described(claims), ...(clause && { condition: clause }) }]
    }
  }
  return []
}

/** B가 자기 행의 권한 값을 스스로 바꾼 뒤 다시 시도한다. */
async function withPromotion(context: Context, operation: Operation, run: Attempt, promotions: Promotion[]): Promise<AttackResult[]> {
  if (promotions.length === 0) return []
  for (const { clause, changed } of statesFor(context, operation, policiesFor(context.table, operation))) {
    for (const { setup, first, promoted } of promotions) {
      const success = (await run({ ...changed, members: changed.members + setup, first })).find((r) => r.outcome === 'allowed' && !r.blind)
      if (success) return [{ ...success, promoted, ...(clause && { condition: clause }) }]
    }
  }
  return []
}

/** B가 스스로 A의 조직에 들어간 뒤 다시 시도한다. 들어갈 명단에서 B를 미리 빼지는 않는다. */
async function withJoin(joins: Join[], context: Context, leaving: (member: string) => string, operation: Operation, run: Attempt): Promise<AttackResult[]> {
  if (joins.length === 0) return []
  for (const { clause, changed } of statesFor(context, operation, policiesFor(context.table, operation))) {
    const opens = async (tried: Context) => (await run(tried)).find((r) => r.outcome === 'allowed' && !r.blind)
    // 행의 상태만으로 이미 열리면 들어간 덕분이 아니다.
    if (clause && await opens(changed)) continue
    for (const { joined, setup, first } of joins) {
      const success = await opens({ ...changed, members: leaving(joined.table) + setup, first })
      if (success) return [{ ...success, joined, ...(!joined.raised && { roster: joined.table }), ...(clause && { condition: clause }) }]
    }
  }
  return []
}

/** B를 A와 같은 방에 둔 뒤 A의 이름으로 추가해 본다. 정책이 방의 상태를 보면 그 상태로도 시도한다. 시험하지 못했으면 그 사실을 남긴다. */
async function withRoommate(context: Context, roommates: Roommate[], states: ParentState[]): Promise<AttackResult[]> {
  let impossible: AttackResult | undefined
  for (const { roommate, setup, values } of roommates) {
    const inside = { ...context, members: context.members + setup, author: roommate.column, seed: { ...context.seed, insertAsA: { ...context.seed.insertAsA, ...values } } }
    for (const at of [inside, ...states.map((state) => inParentState(inside, state))]) {
      const [tried] = await insert(at)
      if (tried!.outcome === 'allowed') return [{ ...tried!, roommate }]
      if (at === inside && tried!.outcome === 'error') impossible ??= tried
    }
  }
  return impossible ? [impossible] : []
}

/** 있는 그대로, 그리고 정책 식마다 A의 행을 그 식에 맞는 상태로 바꾼 공격 준비 */
function statesFor(context: Context, operation: Operation, policies: Policy[]): { clause?: string; changed: Context }[] {
  const states = policies.flatMap((policy) => {
    const clause = clauseOf(policy, operation)
    const changed = clause === null ? undefined : inState(context, clause)
    return clause !== null && changed ? [{ clause, changed }] : []
  })
  return [{ changed: context }, ...states]
}

/** B를 자기 조직에 둔 채, 그래도 막히면 그 조직에서의 역할만 바꿔 다시 시도한다. A의 조직에는 넣지 않는다. */
async function fromElsewhere(context: Context, run: Attempt, { table, organization, column, targets, mine, roles, compares }: Membership, listed: boolean): Promise<AttackResult | undefined> {
  const member = tableSql(table)
  const { rows } = await context.db.query(`select 1 from ${member} where ${mine} and ${ident(column)}::text in (${targets.map(literal).join(', ')})`)
  if (rows.length > 0) return undefined
  // 명단에서 뺀 적이 없으면 있는 그대로의 B는 이미 시험했다.
  for (const values of [...(listed ? [{}] : []), ...roles] as Record<string, string>[]) {
    const change = Object.entries(values).map(([name, to]) => `${ident(name)} = ${literal(to)}`).join(', ')
    const setup = change ? `${WITHOUT_FK} update ${member} set ${change} where ${mine}; set local session_replication_role = origin;` : ''
    const success = (await run({ ...context, members: context.members + setup })).find((r) => r.outcome === 'allowed' && !r.blind)
    if (success) return { ...success, elsewhere: { table, organization, column, values }, ...(!compares && { roster: table }) }
  }
  return undefined
}

/** 회원이 updateUser로 바꾸면 JWT와 auth.users가 함께 바뀐다. */
function claiming(context: Context, claims: Claims, operation: Operation): Context {
  const { rowA, insertAsA } = context.seed
  // 기본값에 맡기던 컬럼도 추가할 때 같은 값을 적어야 정책과 맞는다.
  const compared = Object.values(claims).flatMap((claim) => ('column' in claim ? [[claim.column, (operation === 'insert' ? insertAsA[claim.column] : undefined) ?? rowA[claim.column] ?? null] as const] : []))
  const row = Object.fromEntries(compared)
  const metadata: Record<string, unknown> = {}
  for (const [path, claim] of Object.entries(claims)) {
    const steps = path.split('.')
    let at = metadata
    for (const step of steps.slice(0, -1)) at = (at[step] ??= {}) as Record<string, unknown>
    at[steps.at(-1)!] = 'column' in claim ? row[claim.column] : claim.value
  }
  const save = `${WITHOUT_FK} update auth.users set raw_user_meta_data = ${literal(JSON.stringify(metadata))}::jsonb where id = ${literal(USER_B)};
    set local session_replication_role = origin;`
  return { ...context, metadata, members: context.members + save, seed: { ...context.seed, insertAsA: { ...insertAsA, ...row } } }
}

const described = (claims: Claims) =>
  Object.fromEntries(Object.entries(claims).map(([name, claim]) => [name, 'column' in claim ? '다른 회원과 같은 값' : claim.value]))

interface Context {
  db: PGlite
  table: TableInfo
  seed: SeedTable
  actor: Actor
  target: string
  whereA: string
  /** 행위자를 권한 명단에서 빼는 SQL */
  members: string
  /** 공격 직전에 관리자로 실행할 SQL */
  setup: string
  /** 행위자가 스스로 바꾼 user_metadata */
  metadata?: Record<string, unknown>
  /** 추가한 행에서 A인지 확인할 컬럼. 없으면 주인 컬럼 */
  author?: string
  /** 행위자가 공격 직전에 하는 일 */
  first?: First
}

const execute = ({ db, actor, metadata, first }: Context, sql: string, setup?: string, check?: string) => runAs(db, actor, sql, setup, check, { metadata, first })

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

const permittedColumns = ({ db, table, actor }: Context, privilege: 'select' | 'update') => permitted(db, table, privilege, actor === 'anon' ? 'anon' : 'authenticated')

async function select(context: Context): Promise<AttackResult[]> {
  const columns = await permittedColumns(context, 'select')
  if (columns.length === 0)
    return [result(context, 'select', { ok: false, code: '42501', message: 'SELECT 권한이 없습니다' }, 0)]
  const read = await execute(context,
    `select ${columns.map((name) => `${ident(name)}::text as ${ident(name)}`).join(', ')} from ${context.target}`, context.members + context.setup)
  if (!read.ok) return [result(context, 'select', read, 0)]

  const { primaryKey, owner: ownerInfo } = context.table
  const owner = ownerInfo?.column
  const run = { ...read, rows: read.rows.filter((row) => !owner || !context.seed.others.has(String(row[owner]))) }
  const readable = (names: string[]) => names.length > 0 && names.every((name) => columns.includes(name))
  const identity = readable(primaryKey) ? primaryKey : owner && readable([owner]) ? [owner] : columns
  const isRow = (row: Record<string, unknown>, seeded: Row) => identity.every((name) => row[name] === seeded[name])
  const all = run.rows.map((row) => ({ row: row as Row, who: isRow(row, context.seed.rowA) ? 'userA' as const : isRow(row, context.seed.rowB) ? 'userB' as const : null }))
  const readA = all.some(({ who }) => who === 'userA')
  // 화면에서 비교할 테스트 데이터를 앞에 둔다.
  const shown = [...all.filter(({ who }) => who), ...all.filter(({ who }) => !who)].slice(0, 5)
  return [{
    ...result(context, 'select', run, readA ? run.rows.length : 0),
    columns,
    rows: shown.map(({ row }) => row),
    who: shown.map(({ who }) => who),
    ...(owner && columns.includes(owner) ? { owners: new Set(run.rows.map((row) => row[owner])).size } : {}),
  }]
}

async function insert(context: Context): Promise<AttackResult[]> {
  const { table, target, seed } = context
  const names = Object.keys(seed.insertAsA)
  const values = names.length === 0 ? 'default values'
    : `(${names.map(ident).join(', ')}) values (${names.map((name) => value(seed.insertAsA[name])).join(', ')})`
  // 트리거가 소유자를 바꿀 수 있으므로 A 명의의 행이 실제로 생겼는지 확인한다.
  const ownerA = table.owner && seed.rowA[table.owner.column]
  const [name, expected] = context.author ? [context.author, seed.insertAsA[context.author]] : [table.owner?.column, ownerA]
  const ownedByA = name && expected ? `${ident(name)}::text = ${literal(expected)} and` : ''
  const run = await execute(context, `insert into ${target} ${values}`, context.members + (seed.makeRoom ?? removeRival(table, ownerA, seed.rowA) ?? ''),
    `select count(*)::int as n from ${target} where ${ownedByA} ${CHANGED_NOW}`)
  return [result(context, 'insert', run, run.ok ? Number(run.checked?.n ?? 0) : 0)]
}

async function update(context: Context): Promise<AttackResult[]> {
  const { table, actor, target, seed, whereA } = context
  const owner = table.owner?.column
  const permitted = await permittedColumns(context, 'update')
  const usable = table.columns.filter((column) => !column.generated && permitted.includes(column.name)).map((c) => c.name)
  const keys = [table.primaryKey, ...table.uniques].flat()
  const column = usable.find((name) => name !== owner && !keys.includes(name)) ?? usable.find((name) => name !== owner) ?? usable[0]
  if (!column) return [result(context, 'update', { ok: false, code: '42501', message: 'UPDATE 권한이 없습니다' }, 0)]

  const setup = context.members + context.setup
  let run = await execute(context, `update ${target} set ${ident(column)} = ${ident(column)} where ${whereA}`, setup)
  if (!run.ok && run.code === '42501' && actor === 'userB' && owner && usable.includes(owner)) {
    // WITH CHECK가 소유자를 요구해도 행을 자기 것으로 바꾸면 통과할 수 있다.
    const take = `update ${target} set ${ident(owner)} = ${value(seed.rowB[owner])} where ${whereA}`
    const ready = setup + (removeRival(table, seed.rowB[owner], seed.rowB) ?? '')
    let steal = await execute(context, take, ready)
    // 소유자가 권한 명단을 참조하면 명단에서 뺀 B를 가리킬 수 없다. 외래 키만 끄고 다시 본다.
    if (!steal.ok && steal.code === '23503') steal = await execute(context, take, ready + WITHOUT_FK)
    if (steal.ok ? steal.affected > 0 : steal.code !== '42501') run = steal
  }
  const main = result(context, 'update', run, run.ok ? run.affected : 0)
  if (main.outcome !== 'blocked' || actor === 'userA') return [main]

  const blind = await execute(context, `update ${target} set ${ident(column)} = ${value(seed.rowB[column])}`, setup,
    `select count(*)::int as n from ${target} where ${whereA.replace(`${ident(column)}::text is not distinct from ${value(seed.rowA[column])}`, 'true')} and ${CHANGED_NOW}`)
  return withBlind(main, blind, (checked) => Number(checked?.n) > 0)
}

async function remove(context: Context): Promise<AttackResult[]> {
  const { actor, target, whereA } = context
  const attempt = async (sql: string, check?: string) => {
    const run = await execute(context, sql, context.members + context.setup, check)
    // 다른 테이블이 참조해서 실패했다면 외래 키만 끄고 다시 본다. RLS는 그대로 적용된다.
    return !run.ok && (run.code === '23503' || run.code === '23001') ? execute(context, sql, context.members + context.setup + WITHOUT_FK, check) : run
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
