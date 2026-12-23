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
import { installCompat } from './compat'
import { splitSql } from './split'
import type { GrantMode } from './types'

export interface SqlFile {
  path: string
  content: string
}

export type FailureScope = 'ignored' | 'all' | { tables: string[] } | { view: string } | { definer: string }

export interface MigrationFailure {
  file: string
  line: number
  code: string
  message: string
  /** 이 실패 때문에 판정할 수 없게 된 범위. 테이블은 'public.x' 형식 */
  scope: FailureScope
}

const extensions = { btree_gin, btree_gist, citext, hstore, ltree, pg_trgm, pgcrypto, unaccent, uuid_ossp }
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
export async function runMigrations(db: PGlite, files: SqlFile[]): Promise<MigrationFailure[]> {
  const failures: MigrationFailure[] = []
  for (const file of sortFiles(files)) {
    for (const { sql, line } of splitSql(file.content)) {
      if (/^(begin|start\s+transaction|commit|end|rollback)\b(?!\s+(to|prepared))/i.test(sql)) continue
      if (/^copy\b[\s\S]*\bfrom\s+stdin\b/i.test(sql)) {
        // 데이터가 따라오는 COPY는 실행하면 입력을 기다리며 멈춘다. 데이터는 점검에 필요 없다.
        failures.push({ file: file.path, line, code: 'SKIPPED', message: 'COPY 데이터는 건너뛰었습니다', scope: 'ignored' })
        continue
      }
      try {
        await db.exec(sql)
      } catch (error) {
        const e = error as { code?: string; message?: string }
        failures.push({
          file: file.path, line, code: e.code ?? 'UNKNOWN', message: e.message ?? String(error), scope: scopeOf(sql),
        })
      }
    }
    // 덤프에 흔한 set row_security = off 같은 세션 설정이 공격 결과를 바꾸지 않게 한다.
    await db.exec('reset session authorization'); await db.exec('reset role'); await db.exec('reset all')
    await db.exec(SEARCH_PATH)
  }
  return failures
}

export function sortFiles(files: SqlFile[]): SqlFile[] {
  const name = (file: SqlFile) => file.path.split('/').pop()!
  return [...files].sort((a, b) => (name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : 0))
}

const PART = String.raw`(?:"(?:[^"]|"")+"|[\p{L}_][\p{L}\p{N}_$]*)`
const NAME = String.raw`${PART}(?:\s*\.\s*${PART})?`
const pattern = (text: string) => new RegExp(text.replaceAll('NAME', `(${NAME})`).replaceAll(' ', String.raw`\s+`), 'iu')

const IGNORED = [
  '^(create|drop|alter) extension\\b', '^comment on\\b', '^(create|alter|drop) publication\\b', '^set\\b', '^notify\\b',
  '^(insert|update|delete|copy|truncate)\\b', '^select (cron|net|pgmq|vault|realtime)\\s*\\.',
  '^(create|alter|drop) policy (if exists )?NAME on storage\\s*\\.',
  // 아래 구문이 실패하면 이를 쓰는 테이블과 정책도 스스로 실패해 따로 기록된다.
  '^(create|alter|drop) (type|domain|schema|sequence|role|collation|cast|aggregate|event)\\b',
  '^(create|alter|drop) (or replace )?(function|procedure)\\b', '^(create|alter|drop) (or replace )?(materialized )?view\\b',
  '^(grant|revoke)\\b[\\s\\S]*? on (all )?(function|functions|procedure|routine|routines|sequence|sequences|type|language|database|foreign)\\b',
  '^(grant|revoke)\\b[\\s\\S]*? on schema (?!"?public\\b)', '^(grant|revoke)\\b[\\s\\S]*? in schema (?!"?public\\b)',
].map(pattern)

const TABLE = [
  '^create (?:unlogged )?table (?:if not exists )?NAME',
  '^(?:alter|drop) table (?:if exists )?(?:only )?NAME',
  `^(?:create|alter|drop) policy (?:if exists )?${PART} on NAME`,
  `^(?:create|drop) (?:or replace )?(?:constraint )?trigger (?:if exists )?${PART}\\b[\\s\\S]*? on NAME`,
  '^create (?:unique )?index\\b[\\s\\S]*? on (?:only )?NAME',
].map(pattern)

const VIEW = pattern('^create (?:or replace )?(?:materialized )?view (?:if not exists )?NAME')
const FUNCTION = pattern('^create (?:or replace )?function NAME')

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

function scopeOf(sql: string): FailureScope {
  const text = stripComments(sql)
  const view = VIEW.exec(text)
  if (view) return { view: normalizeName(view[1]!) }
  const definer = /\bsecurity\s+definer\b/i.test(text) && !/\breturns\s+(event_)?trigger\b/i.test(text) && FUNCTION.exec(text)
  if (definer) return { definer: normalizeName(definer[1]!) }
  if (IGNORED.some((regex) => regex.test(text))) return 'ignored'
  const tables = tablesOf(sql)
  return tables.length > 0 ? { tables } : 'all'
}

function normalizeName(raw: string): string {
  const parts = (raw.match(new RegExp(PART, 'gu')) ?? []).map((part) =>
    part.startsWith('"') ? part.slice(1, -1).replaceAll('""', '"') : part.toLowerCase())
  return parts.length > 1 ? parts.join('.') : `public.${parts[0]}`
}

function stripComments(sql: string): string {
  return sql.replace(/'[^']*'|"[^"]*"|--[^\n]*|\/\*[\s\S]*?\*\//g, (token) =>
    token.startsWith('--') || token.startsWith('/*') ? ' ' : token).trim()
}
