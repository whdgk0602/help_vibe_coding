import type { PGlite } from '@electric-sql/pglite'
import { type Actor, USER_A, USER_B } from './types'

export type RunResult =
  | { ok: true; rows: Record<string, unknown>[]; affected: number; checked?: Record<string, unknown> }
  | { ok: false; code: string; message: string }

const IDENTITY: Record<Actor, { role: 'anon' | 'authenticated'; sub?: string; aal?: 'aal1' }> = {
  anon: { role: 'anon' },
  userA: { role: 'authenticated', sub: USER_A, aal: 'aal1' },
  userB: { role: 'authenticated', sub: USER_B, aal: 'aal1' },
}

/** 행위자가 본 쿼리 전에 스스로 하는 일. check의 ok가 참이어야 이어서 한다. */
export interface First {
  sql: string
  check: string
}

/**
 * 행위자의 역할과 JWT로 쿼리 하나를 실행하고 항상 롤백한다.
 * metadata는 행위자가 스스로 바꾼 user_metadata다.
 * adminSetup은 역할 전환 전에, adminCheck는 롤백 직전에 관리자 권한으로 실행된다.
 */
export async function runAs(
  db: PGlite, actor: Actor, sql: string, adminSetup?: string, adminCheck?: string,
  { metadata, first }: { metadata?: Record<string, unknown>; first?: First } = {},
): Promise<RunResult> {
  const identity = IDENTITY[actor]
  await db.exec('begin')
  try {
    if (adminSetup) {
      try {
        await db.exec(adminSetup)
      } catch (error) {
        return { ok: false, code: 'SETUP', message: describe(error).message }
      }
    }
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ ...identity, ...(metadata && { user_metadata: metadata }) })])
    await db.exec(`set local row_security = on; set local role ${identity.role}`)
    if (first) {
      const failed = await prepare(db, first)
      if (failed) return { ok: false, code: 'FIRST', message: failed }
      await db.exec(`set local role ${identity.role}`)
    }
    const result = await db.query<Record<string, unknown>>(sql)
    const success = { ok: true as const, rows: result.rows, affected: result.affectedRows ?? 0 }
    if (!adminCheck) return success
    await db.exec('reset role')
    return { ...success, checked: (await db.query<Record<string, unknown>>(adminCheck)).rows[0] }
  } catch (error) {
    return { ok: false, ...describe(error) }
  } finally {
    await db.exec('rollback')
  }
}

export type Comparison =
  | { ok: true; rows: Row[]; direct: Row[]; /** 읽을 때마다 값이 바뀌거나 직접 읽지 못하면 비교할 수 없다. */ comparable: boolean }
  | { ok: false; code: string; message: string }
type Row = Record<string, string | null>

/**
 * 행위자로 sql을 읽고, 관리자가 follow를 실행한 뒤 direct를 이어서 읽는다. now()가 같도록 한 트랜잭션에서 하고 항상 롤백한다.
 * direct를 읽을 권한이 없으면 볼 수 있는 행이 없는 것이다.
 */
export async function compareAs(db: PGlite, actor: Actor, sql: string, direct: string, setup: string, follow: string): Promise<Comparison> {
  const { role } = IDENTITY[actor]
  await db.exec('begin')
  try {
    if (setup.trim()) await db.exec(setup)
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(IDENTITY[actor])])
    await db.exec(`set local row_security = on; set local role ${role}`)
    const { rows } = await db.query<Row>(sql)
    try {
      await db.exec(`reset role; ${follow} set local role ${role}`)
      const first = (await db.query<Row>(direct)).rows
      const again = (await db.query<Row>(direct)).rows
      return { ok: true, rows, direct: first, comparable: JSON.stringify(first) === JSON.stringify(again) }
    } catch (error) {
      return { ok: true, rows, direct: [], comparable: describe(error).code === '42501' }
    }
  } catch (error) {
    return { ok: false, ...describe(error) }
  } finally {
    await db.exec('rollback')
  }
}

export type Called = { ok: true; rows: unknown[]; before: unknown; after: unknown } | { ok: false; code: string; message: string }

/** 행위자로 함수를 부르고, 부르기 전후의 상태를 관리자로 읽는다. 항상 롤백한다. */
export async function callAs(db: PGlite, actor: Actor, sql: string, setup: string, snapshot: string): Promise<Called> {
  const { role } = IDENTITY[actor]
  const read = async () => (await db.query<{ state: unknown }>(snapshot)).rows[0]!.state
  await db.exec('begin')
  try {
    if (setup) await db.exec(setup)
    const before = await read()
    const email = actor === 'anon' ? {} : { email: actor === 'userA' ? 'a@example.test' : 'b@example.test' }
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ ...IDENTITY[actor], ...email })])
    await db.exec(`set local row_security = on; set local role ${role}`)
    const { rows } = await db.query<{ r: unknown }>(sql)
    await db.exec('reset role')
    return { ok: true, rows: rows.map(({ r }) => r), before, after: await read() }
  } catch (error) {
    return { ok: false, ...describe(error) }
  } finally {
    await db.exec('rollback')
  }
}

/** 실패하면 이유를 돌려준다. 끝나면 관리자 역할이다. */
async function prepare(db: PGlite, { sql, check }: First): Promise<string | undefined> {
  try {
    await db.exec(sql)
    await db.exec('reset role')
    return (await db.query<{ ok: boolean }>(check)).rows[0]?.ok ? undefined : '값이 바뀌지 않았습니다'
  } catch (error) {
    return describe(error).message
  }
}

function describe(error: unknown): { code: string; message: string } {
  const e = error as { code?: string; message?: string }
  return { code: e.code ?? 'UNKNOWN', message: e.message ?? String(error) }
}
