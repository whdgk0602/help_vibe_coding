import type { PGlite } from '@electric-sql/pglite'
import { attackAll } from './attack'
import { type Catalog, readCatalog, type TableInfo } from './catalog'
import { buildFix } from './fix'
import { findJoins } from './join'
import { judge, operationsFor } from './judge'
import { openBranches, openPolicies, policiesFor } from './policy'
import { trustingPolicies, withoutComments } from './metadata'
import { type Count, createDb, functionOf, type MigrationFailure, runMigrations, sortFiles, type SqlFile, tablesOf, viewOf } from './migrate'
import { readSources } from './privilege'
import { findPromotions } from './promotion'
import { attackRoutines } from './routine'
import { seed } from './seed'
import { splitSql } from './split'
import { literal, tableSql } from './sql'
import type { Actor, AttackResult, Finding, GrantMode, Operation } from './types'
import { attackViews, fixView } from './view'

export type OnProgress = (step: 'db' | 'migrate' | 'seed' | 'attack', done?: number, total?: number) => void

export interface ScanOptions {
  grantMode?: GrantMode
  publicTables?: Set<string>
  onProgress?: OnProgress
}

export interface ScanResult {
  findings: Finding[]
  attacks: AttackResult[]
  failures: MigrationFailure[]
  grantMode: GrantMode
}

export interface VerifyResult {
  /** 공격 차단과 정상 사용 유지를 모두 만족함 */
  fixed: boolean
  attacksBlocked: boolean
  ownerPreserved: boolean
  /** 수정 전에는 됐지만 이제 안 되는 본인 작업 */
  lostAccess: Operation[]
  /** 점검한 테이블이 아닌데 본인이 못 쓰게 된 테이블 */
  lostTables?: string[]
  /** 수정 전에는 막혔지만 이제 되는 타인의 접근 */
  newlyExposed: { actor: Actor; operation: Operation }[]
  after: AttackResult[]
  error?: string
}

export async function scan(files: SqlFile[], options: ScanOptions = {}): Promise<ScanResult> {
  const { grantMode = 'legacy', publicTables = new Set<string>(), onProgress } = options
  const count = countAs(onProgress)
  onProgress?.('db')
  const db = await createDb(grantMode)
  try {
    onProgress?.('migrate')
    const failures = await runMigrations(db, files, count('migrate'))
    const catalog = await readCatalog(db)
    onProgress?.('seed')
    const seeded = await seed(db, catalog, count('seed'))
    onProgress?.('attack')
    const promotions = await findPromotions(db, catalog, seeded)
    const tableAttacks = await attackAll(db, catalog, seeded, promotions, await findJoins(db, catalog, seeded), undefined, count('attack'))
    const views = await attackViews(db, catalog, seeded, tableAttacks)
    const routines = await attackRoutines(db, catalog, seeded, promotions)
    const attacks = [...tableAttacks, ...views.attacks, ...routines.attacks]
    const findings = judge({ catalog, attacks, seedFailed: seeded.failed, failures, publicTables, promotions, closedViews: views.closed, closedRoutines: routines.closed })
    attachDetails(findings, catalog, attacks, files)
    for (const finding of findings.filter((f) => f.ruleId === 'rls/view' && f.status === 'reproduced')) {
      const view = catalog.views!.find(({ name }) => finding.id === `rls/view:${name}`)!
      const sql = await fixView(db, view.name, catalog, seeded, tableAttacks)
      const through = attacks.some((a) => a.table === view.name && a.view?.through)
      const inside = view.calls.length > 0 && view.uses.every(({ kind, invoker }) => kind === 'r' || (kind === 'v' && invoker))
      finding.fix = sql ? { sql, guidance: '뷰가 원본 테이블의 접근 정책을 따르게 합니다. 관리자용 화면처럼 모두의 데이터를 봐야 하는 곳에서 이 뷰를 쓴다면 서버로 옮겨야 합니다.' }
        : inside || through ? { guidance: `${inside ? '뷰는 읽는 사람의 권한을 따르지만, 안에서' : '뷰가 안에서'} 부르는 ${view.calls.join(', ')} 함수가 접근 정책을 따르지 않습니다. 함수 안에서 auth.uid()로 본인의 데이터만 돌려주도록 고치세요.` }
        : { guidance: '이 뷰는 security_invoker를 켜는 것만으로는 고칠 수 없습니다. 켤 수 없거나 본인도 볼 수 없게 됩니다. 외부에서 쓰지 않는 뷰라면 anon과 authenticated의 권한을 모두 회수하세요. 앱에서 쓴다면 뷰의 조건에 본인 확인(auth.uid())을 넣고 추가·수정·삭제 권한을 회수하세요.' }
    }
    if (grantMode === 'legacy') await noteAssumedGrants(findings, files, () => onProgress?.('attack'))
    return { findings, attacks, failures, grantMode }
  } finally {
    await db.close()
  }
}

/** 새 DB에 원본과 수정 SQL을 적용하고 같은 공격과 본인 작업을 다시 시도한다. */
export async function verifyFix(files: SqlFile[], table: string, fixSql: string, before: ScanResult, onProgress?: OnProgress): Promise<VerifyResult> {
  const failed = (error: string, after: AttackResult[] = []): VerifyResult =>
    ({ fixed: false, attacksBlocked: false, ownerPreserved: false, lostAccess: [], newlyExposed: [], after, error })
  const db = await createDb(before.grantMode)
  const count = countAs(onProgress)
  try {
    await runMigrations(db, files, count('migrate'))
    try {
      await db.exec(fixSql)
    } catch (error) {
      return failed(`수정 SQL을 실행하지 못했습니다: ${(error as Error).message}`)
    }
    const catalog = await readCatalog(db)
    const seeded = await seed(db, catalog, count('seed'))
    const viewed = before.attacks.some((a) => a.view && a.table === table)
    if (!viewed && !seeded.tables.has(table)) return failed(seeded.failed.get(table) ?? '수정 후 테이블을 찾지 못했습니다')

    // 권한을 적어 둔 테이블을 고치는 수정이면, 본인이 그 테이블을 계속 쓸 수 있는지도 본다.
    const tables = new Set([table, ...(catalog.views?.find((v) => viewed && v.name === table)?.uses.map(({ name }) => name) ?? []), ...before.attacks.flatMap((a) => (a.table === table ? [a.promoted?.table ?? [], a.joined?.raised ? a.joined.table : []].flat() : []))])
    const all = await attackAll(db, catalog, seeded, await findPromotions(db, catalog, seeded), await findJoins(db, catalog, seeded), tables)
    if (viewed) all.push(...(await attackViews(db, catalog, seeded, all, table)).attacks)
    const after = all.filter((a) => a.table === table)
    const same = (a: AttackResult, b: AttackResult) => a.table === b.table && a.actor === b.actor && a.operation === b.operation
    const targets = reproducedOperations(before.findings, table)
    const attacksBlocked = before.attacks
      .filter((a) => a.table === table && a.actor !== 'userA' && a.outcome === 'allowed' && !a.roster && targets.includes(a.operation))
      .every((attack) => after.filter((a) => same(a, attack) && !a.roster).every((a) =>
        a.outcome === 'blocked' || (a.condition !== undefined && a.operation === 'select')))
    const lost = before.attacks
      .filter((a) => tables.has(a.table) && a.actor === 'userA' && a.outcome === 'allowed')
      // 관리자 권한 덕분에만 되는 것은 본인 접근이 유지된 것이 아니다.
      .filter((own) => !all.some((a) => same(a, own) && a.outcome === 'allowed' && (!a.roster || own.roster)))
    const lostAccess = lost.map((a) => a.operation)
    const lostTables = [...new Set(lost.map((a) => a.table))].filter((name) => name !== table)
    const ownerPreserved = lostAccess.length === 0
    const newlyExposed = all
      .filter((a) => a.actor !== 'userA' && a.outcome === 'allowed')
      .filter((a) => !before.attacks.some((b) => same(a, b) && b.outcome === 'allowed' && (a.roster || !b.roster) && (a.condition || !b.condition) && (a.elsewhere || !b.elsewhere) && (a.metadata || !b.metadata) && (a.promoted || !b.promoted) && (a.joined || !b.joined) && (a.roommate || !b.roommate)))
      .map(({ actor, operation }) => ({ actor, operation }))
    return {
      fixed: attacksBlocked && ownerPreserved && newlyExposed.length === 0,
      attacksBlocked, ownerPreserved, lostAccess: inOrder(lostAccess), ...(lostTables.length > 0 && { lostTables }), newlyExposed, after,
    }
  } finally {
    await db.close()
  }
}

const countAs = (onProgress?: OnProgress) => (step: Parameters<OnProgress>[0]): Count => (done, total) => onProgress?.(step, done, total)

const inOrder = (operations: Operation[]) =>
  (['select', 'insert', 'update', 'delete'] as const).filter((operation) => operations.includes(operation))

const operationsOf = (finding: Finding) => operationsFor(finding.ruleId)

const reproducedOperations = (findings: Finding[], table: string) =>
  findings.filter((f) => f.status === 'reproduced' && f.id.endsWith(`:${table}`)).flatMap(operationsOf)

/** 이름이 같은 함수가 여러 개면 문제가 나온 함수를 만든 문장을 찾는다. */
function createdRoutine<T extends { sql: string; routine?: string }>(finding: Finding, catalog: Catalog, statements: T[]): T | undefined {
  const same = statements.filter((s) => finding.id === `rls/definer:${s.routine}`)
  const signature = finding.evidence.flatMap((e) => (e.kind === 'attack' && e.result.actor !== 'userA' && e.result.outcome === 'allowed' ? [e.result.routine?.signature] : []))[0]
  const body = signature && catalog.routines?.find((r) => r.signature === signature)?.body.trim()
  return (body && same.findLast((s) => withoutComments(s.sql).includes(body))) || same.at(-1)
}

/** 원인 SQL의 위치와 수정안을 붙인다. */
function attachDetails(findings: Finding[], catalog: Catalog, attacks: AttackResult[], files: SqlFile[]) {
  const statements = sortFiles(files).flatMap((file) =>
    splitSql(file.content).map((s) => ({ ...s, file: file.path, tables: tablesOf(s.sql), view: viewOf(s.sql), routine: functionOf(s.sql) })))
  for (const finding of findings) {
    const open = finding.status !== 'passed' && finding.status !== 'inconclusive'
    const created = !open ? undefined : finding.ruleId === 'rls/view' ? statements.findLast((s) => finding.id === `rls/view:${s.view}`)
      : finding.ruleId === 'rls/definer' ? createdRoutine(finding, catalog, statements) : undefined
    if (created) {
      finding.location = { file: created.file, line: created.line }
      finding.evidence.unshift({ kind: 'code', excerpt: created.sql })
    }
    const table = catalog.tables.find((t) => finding.id === `${finding.ruleId}:${t.name}`)
    if (!table || finding.status === 'passed' || finding.status === 'inconclusive') continue
    if (finding.status === 'reproduced') finding.fix = buildFix(table, findings, attacks, catalog)

    // 자기 행을 바꿔 얻은 권한이거나 스스로 들어간 것이면, 그렇게 하도록 둔 정책이 원인이다.
    const promoted = finding.evidence.flatMap((e) => (e.kind === 'attack' ? e.result.promoted ?? (e.result.joined && (!e.result.roster || finding.ruleId === 'rls/join') ? e.result.joined : []) : []))[0]
    const source = catalog.tables.find((t) => t.name === promoted?.table) ?? table
    const own = statements.filter((s) => s.tables.includes(source.name))
    const cause = findPolicy(own, source, promoted ? [promoted.by] : operationsOf(finding), finding, catalog) ?? own.find((s) => /^create\s/i.test(s.sql) && /^\S+\s+(unlogged\s+)?table\b/i.test(s.sql))
    if (!cause) continue
    finding.location = { file: cause.file, line: cause.line }
    finding.evidence.unshift({ kind: 'code', excerpt: cause.sql })
  }
}

function findPolicy<T extends { sql: string }>(statements: T[], table: TableInfo, operations: readonly Operation[], finding: Finding, catalog: Catalog): T | undefined {
  if (!table.rlsEnabled) return undefined
  const open = operations.flatMap((operation) => openPolicies(table, operation))
  const shared = operations.flatMap((operation) => policiesFor(table, operation).filter((policy) => openBranches(table, policy, operation).length > 0))
  const trusting = operations.flatMap((operation) => trustingPolicies(table, operation, catalog.metadataFunctions))
  const member = finding.evidence.flatMap((e) => (e.kind === 'attack' && e.result.elsewhere && !e.result.roster ? [e.result.elsewhere.table] : []))[0]
  const comparing = member ? operations.flatMap((operation) => policiesFor(table, operation).filter((policy) =>
    readSources(`${policy.using ?? ''}\n;\n${policy.check ?? ''}`, catalog).some(({ relations }) => [...relations.values()].includes(member)))) : []
  const byMetadata = finding.evidence.some((e) => e.kind === 'attack' && e.result.metadata)
  const policies = [...(byMetadata ? [trusting] : []), comparing, open, shared, trusting, operations.flatMap((operation) => policiesFor(table, operation))].find((found) => found.length > 0) ?? table.policies
  const names = policies.map((policy) => policy.name)
  return statements.findLast(({ sql }) => /^create\s+policy\b/i.test(sql) && names.some((name) => {
    const written = /^create\s+policy\s+(?:"((?:[^"]|"")+)"|(\S+))/i.exec(sql)
    return written?.[1]?.replaceAll('""', '"') === name || written?.[2]?.toLowerCase() === name
  }))
}

/** 마이그레이션에 GRANT가 없으면, 자동 GRANT가 사라진 뒤 만든 테이블에서는 결과가 다를 수 있다고 알린다. */
async function noteAssumedGrants(findings: Finding[], files: SqlFile[], onCount: Count) {
  // 함수의 실행 권한은 이 변경과 관계가 없다.
  const affected = findings.filter((f) => f.ruleId !== 'rls/definer' && operationsOf(f).length > 0 && (f.status === 'reproduced' || f.status === 'needs_review'))
  if (affected.length === 0) return
  const db = await createDb('explicit')
  try {
    await runMigrations(db, files, onCount)
    for (const finding of affected) {
      const table = finding.id.slice(finding.ruleId.length + 1)
      if (!(await hasGrant(db, table)))
        finding.note = 'Supabase의 이전 기본 권한으로 만든 테이블을 기준으로 한 결과입니다. 2026년 변경 이후에 만든 테이블은 권한을 직접 주기 전까지 외부에서 접근할 수 없습니다.'
    }
  } finally {
    await db.close()
  }
}

async function hasGrant(db: PGlite, table: string): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(
    `select bool_or(has_any_column_privilege(role, c.oid, 'select, insert, update') or has_table_privilege(role, c.oid, 'delete')) as ok
     from pg_class c, unnest(array['anon', 'authenticated']) role where c.oid = to_regclass(${literal(tableSql(table))})`)
  return rows[0]?.ok === true
}
