import { PGlite } from '@electric-sql/pglite'
import { btree_gin } from '@electric-sql/pglite/contrib/btree_gin'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { citext } from '@electric-sql/pglite/contrib/citext'
import { hstore } from '@electric-sql/pglite/contrib/hstore'
import { ltree } from '@electric-sql/pglite/contrib/ltree'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { unaccent } from '@electric-sql/pglite/contrib/unaccent'
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp'
import { vector } from '@electric-sql/pglite-pgvector'
import { blockSteps, calledFunctions, stripComments, withoutHandlers } from './block'
import { installCompat } from './compat'
import { splitSql } from './split'
import type { GrantMode } from './types'

export interface SqlFile {
  path: string
  content: string
}

/** 끝낸 개수와 전체 개수 */
export type Count = (done: number, total: number) => void

export type FailureScope = 'ignored' | 'all' | { tables: string[] } | { view: string } | { definer: string }

export interface MigrationFailure {
  file: string
  line: number
  code: string
  message: string
  /** 이 실패 때문에 판정할 수 없게 된 범위. 테이블은 'public.x' 형식 */
  scope: FailureScope
}

const extensions = { btree_gin, btree_gist, citext, hstore, ltree, pg_trgm, pgcrypto, unaccent, uuid_ossp, vector }
const SEARCH_PATH = 'set search_path to public, extensions'
const snapshots = new Map<GrantMode, Promise<Blob | File>>()

/** Supabase 호환 환경이 설치된 새 DB. 두 번째부터는 메모리의 스냅샷에서 빠르게 시작한다. */
export async function createDb(mode: GrantMode): Promise<PGlite> {
  let snapshot = snapshots.get(mode)
  if (!snapshot) {
    snapshot = buildSnapshot(mode)
    snapshots.set(mode, snapshot)
    snapshot.catch(() => snapshots.delete(mode))
  }
  const db = await PGlite.create({ extensions, loadDataDir: await snapshot })
  await db.exec(SEARCH_PATH)
  return db
}

async function buildSnapshot(mode: GrantMode): Promise<Blob | File> {
  const db = await PGlite.create({ extensions })
  try {
    await installCompat(db, mode)
    await db.exec(`
      create extension "uuid-ossp" with schema extensions;
      create extension pgcrypto with schema extensions;`)
    return await db.dumpDataDir('none')
  } finally {
    await db.close()
  }
}

/** 파일명 순으로 한 문장씩 실행한다. 실패한 문장은 기록하고 계속한다. */
export async function runMigrations(db: PGlite, files: SqlFile[], onCount?: Count): Promise<MigrationFailure[]> {
  const failures: MigrationFailure[] = []
  const sources = sortFiles(files).map((file) => ({ file, statements: splitSql(file.content) }))
  const total = sources.reduce((sum, { statements }) => sum + statements.length, 0)
  let done = 0
  for (const { file, statements } of sources) {
    for (const { sql: written, line } of statements) {
      onCount?.(++done, total)
      // 한 문장씩 실행하므로 트랜잭션이 없다. 되돌리는 rollback to는 앞의 변경을 취소하므로 건너뛰지 않는다.
      if (/^(begin|start\s+transaction|commit|end|rollback)\b(?!\s+(to|prepared))|^(lock|savepoint|release)\b/i.test(written)) continue
      const sql = withoutServer(written) ?? written
      if (/^copy\b[\s\S]*\bfrom\s+stdin\b/i.test(sql)) {
        // 데이터가 따라오는 COPY는 실행하면 입력을 기다리며 멈춘다. 데이터는 점검에 필요 없다.
        failures.push({ file: file.path, line, code: 'SKIPPED', message: 'COPY 데이터는 건너뛰었습니다', scope: 'ignored' })
        continue
      }
      const record = async (error: unknown) => {
        const e = error as { code?: string; message?: string }
        failures.push({
          file: file.path, line, code: e.code ?? 'UNKNOWN', message: e.message ?? String(error), scope: scopeOf(sql, await knownFunctions(db)),
        })
      }
      const swallowed = await runWithoutHandlers(db, sql)
      if (swallowed === 'done') continue
      try {
        await db.exec(sql)
        if (swallowed) await record(swallowed)
      } catch (error) {
        await record(error)
      }
    }
    // 덤프에 흔한 set row_security = off 같은 세션 설정이 공격 결과를 바꾸지 않게 한다.
    await db.exec('reset session authorization'); await db.exec('reset role'); await db.exec('reset all')
    await db.exec(SEARCH_PATH)
  }
  return failures
}

/** 이미 있는 것을 다시 만들 때의 오류. 실제 프로젝트에서도 똑같이 건너뛴다. */
const ALREADY_EXISTS = /^(42710|42P07|42701|42P06|42723|23505)$/

/**
 * EXCEPTION 처리는 실패를 숨긴다. 처리를 뺀 채로 먼저 실행해 숨은 실패를 찾는다.
 * 그대로 성공하면 'done', 숨은 실패가 있으면 되돌리고 그 오류를 돌려준다.
 */
async function runWithoutHandlers(db: PGlite, sql: string): Promise<unknown> {
  const bare = /^do\b/i.test(sql) ? withoutHandlers(sql) : undefined
  if (!bare) return undefined
  await db.exec('begin')
  try {
    await db.exec(bare)
    await db.exec('commit')
    return 'done'
  } catch (error) {
    await db.exec('rollback')
    return ALREADY_EXISTS.test((error as { code?: string }).code ?? '') ? undefined : error
  }
}

export function sortFiles(files: SqlFile[]): SqlFile[] {
  const name = (file: SqlFile) => file.path.split('/').pop()!
  return [...files].sort((a, b) => (name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : 0))
}

const PART = String.raw`(?:"(?:[^"]|"")+"|[\p{L}_][\p{L}\p{N}_$]*)`
const NAME = String.raw`${PART}(?:\s*\.\s*${PART})?`
const pattern = (text: string) => new RegExp(text.replaceAll('NAME', `(${NAME})`).replaceAll(' ', String.raw`\s+`), 'iu')

const IGNORED = [
  '^(create|drop|alter) (extension|foreign data wrapper|server|user mapping)\\b', '^comment on\\b', '^(create|alter|drop) publication\\b', '^set\\b', '^notify\\b',
  '^(insert|update|delete|copy|truncate)\\b', '^with\\b[\\s\\S]*\\b(insert into|update|delete from) ', '^(select|perform) (cron|net|pgmq|vault|realtime)\\s*\\.',
  '^(create|alter|drop) policy (if exists )?NAME on storage\\s*\\.',
  // 아래 구문이 실패하면 이를 쓰는 테이블과 정책도 스스로 실패해 따로 기록된다.
  '^(create|alter|drop) (type|domain|schema|sequence|role|collation|cast|aggregate|event)\\b',
  '^(create|alter|drop) (or replace )?(function|procedure)\\b', '^(create|alter|drop) (or replace )?(materialized )?view\\b',
  '^(grant|revoke)\\b[\\s\\S]*? on (all )?(function|functions|procedure|routine|routines|sequence|sequences|type|language|database|foreign)\\b',
  '^(grant|revoke)\\b[\\s\\S]*? on schema (?!"?public\\b)', '^(grant|revoke)\\b[\\s\\S]*? in schema (?!"?public\\b)',
].map(pattern)

const TABLE = [
  '^create (?:unlogged )?table (?:if not exists )?NAME',
  '^(?:create|alter|drop) foreign table (?:if (?:not )?exists )?NAME',
  '^(?:alter|drop) table (?:if exists )?(?:only )?NAME',
  `^(?:create|alter|drop) policy (?:if exists )?${PART} on NAME`,
  `^(?:create|drop) (?:or replace )?(?:constraint )?trigger (?:if exists )?${PART}\\b[\\s\\S]*? on NAME`,
  '^create (?:unique )?index\\b[\\s\\S]*? on (?:only )?NAME',
].map(pattern)

const VIEW = pattern('^create (?:or replace )?(?:materialized )?view (?:if not exists )?NAME')
/** 문장이 만드는 뷰 */
export function viewOf(sql: string): string | undefined {
  const match = VIEW.exec(stripComments(sql))
  return match ? normalizeName(match[1]!) : undefined
}

const FUNCTION = pattern('^create (?:or replace )?function NAME')
/** 문장이 만드는 함수 */
export function functionOf(sql: string): string | undefined {
  const match = FUNCTION.exec(stripComments(sql))
  return match ? normalizeName(match[1]!) : undefined
}

const FOREIGN = pattern('^create foreign table (if not exists )?NAME')

/**
 * Stripe 같은 외부 서비스의 테이블은 연결할 수 없으므로 같은 컬럼의 빈 테이블로 만든다. 이 테이블을 쓰는 트리거가 실행되게 하려는 것이다.
 * 외부 테이블에는 RLS가 없어, 점검하는 public에 있으면 바꾸지 않고 판정 불가로 남긴다.
 */
function withoutServer(sql: string): string | undefined {
  const text = stripComments(sql)
  const match = FOREIGN.exec(text)
  if (!match || normalizeName(match[2]!).startsWith('public.')) return undefined
  const options = /\boptions\s*\((?:'(?:[^']|'')*'|[^')])*\)/gi
  return text.replace(options, '').replace(/^create\s+foreign/i, 'create').replace(/\)\s*server\s+[^)]*$/i, ')')
}

const GRANT = new RegExp(
  String.raw`^(?:grant|revoke)\s[\s\S]*?\son\s+(?:table\s+)?((?:${NAME})(?:\s*,\s*${NAME})*)\s+(?:to|from)\s`, 'iu')

/** 문장이 다루는 테이블. 특정할 수 없으면 빈 배열 */
export function tablesOf(sql: string): string[] {
  const text = stripComments(sql)
  for (const regex of TABLE) {
    const match = regex.exec(text)
    if (match) return [normalizeName(match[1]!)]
  }
  const grant = GRANT.exec(text)
  return grant ? (grant[1]!.match(new RegExp(NAME, 'giu')) ?? []).map(normalizeName) : []
}

/** 이 함수가 권한이나 구조를 바꾸지 않는다고 확인됐는지 */
type IsKnown = (name: string) => boolean

function scopeOf(sql: string, isKnown: IsKnown): FailureScope {
  const text = stripComments(sql)
  if (/^do\b/i.test(text)) return scopeOfBlock(text, isKnown)
  if (/^(insert|update|delete|with)\b/i.test(text) && !calledFunctions(text).every(isKnown)) return 'all'
  const view = VIEW.exec(text)
  if (view) return { view: normalizeName(view[1]!) }
  const definer = /\bsecurity\s+definer\b/i.test(text) && !/\breturns\s+(event_)?trigger\b/i.test(text) && FUNCTION.exec(text)
  if (definer) return { definer: normalizeName(definer[1]!) }
  if (IGNORED.some((regex) => regex.test(text))) return 'ignored'
  const tables = tablesOf(sql)
  return tables.length > 0 ? { tables } : 'all'
}

/** DO 블록 안의 문장들이 다루는 범위를 합친다. 실패하면 블록 전체가 취소되므로 모두 영향을 받는다. */
function scopeOfBlock(block: string, isKnown: IsKnown): FailureScope {
  const steps = blockSteps(block, isKnown)
  if (!steps?.some((step) => step.kind !== 'harmless')) return 'all'
  const tables = new Set<string>()
  for (const step of steps) {
    if (step.kind !== 'schema') continue
    for (const { sql } of splitSql(step.sql)) {
      const scope = scopeOf(sql, isKnown)
      if (scope === 'ignored') continue
      if (scope === 'all' || !('tables' in scope)) return 'all'
      for (const table of scope.tables) tables.add(table)
    }
  }
  return tables.size > 0 ? { tables: [...tables] } : 'ignored'
}

const PLATFORM = /^(cron|net|pgmq|vault|realtime)\./

/** 지금 DB에 있는 함수를 보고 판단한다. 없는 함수는 무엇을 하는지 알 수 없다. */
async function knownFunctions(db: PGlite): Promise<IsKnown> {
  const { rows } = await db.query<{ name: string; source: string | null }>(`
    select p.proname as name, case when n.nspname in ('pg_catalog', 'information_schema') then null
      else coalesce(p.prosrc, '') || coalesce(pg_get_function_sqlbody(p.oid), '') end as source
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace`)
  const names = new Set(rows.map((row) => row.name))
  const custom = rows.filter((row) => row.source)
  const unsafe = new Set(custom.filter((row) => /\b(execute|create|alter|drop|grant|revoke|call|set_config)\b/i.test(row.source!)).map((row) => row.name))
  // 바꾸는 함수를 부르는 함수도 마찬가지다.
  for (let size = -1; size !== unsafe.size;) {
    size = unsafe.size
    for (const { name, source } of custom)
      if (!unsafe.has(name) && (source!.match(/[\p{L}_][\p{L}\p{N}_$]*/gu) ?? []).some((word) => unsafe.has(word))) unsafe.add(name)
  }
  return (name) => {
    const short = name.slice(name.lastIndexOf('.') + 1)
    return PLATFORM.test(name) || (names.has(short) && !unsafe.has(short))
  }
}

function normalizeName(raw: string): string {
  const parts = (raw.match(new RegExp(PART, 'gu')) ?? []).map((part) =>
    part.startsWith('"') ? part.slice(1, -1).replaceAll('""', '"') : part.toLowerCase())
  return parts.length > 1 ? parts.join('.') : `public.${parts[0]}`
}
