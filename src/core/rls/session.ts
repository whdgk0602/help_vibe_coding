import type { PGlite } from '@electric-sql/pglite'
import { type Actor, USER_A, USER_B } from './types'

export type RunResult =
  | { ok: true; rows: Record<string, unknown>[]; affected: number }
  | { ok: false; code: string; message: string }

const IDENTITY: Record<Actor, { role: 'anon' | 'authenticated'; sub?: string }> = {
  anon: { role: 'anon' },
  userA: { role: 'authenticated', sub: USER_A },
  userB: { role: 'authenticated', sub: USER_B },
}

/** 행위자의 역할과 JWT로 쿼리 하나를 실행하고 항상 롤백한다. adminSetup은 역할 전환 전에 실행된다. */
export async function runAs(db: PGlite, actor: Actor, sql: string, adminSetup?: string): Promise<RunResult> {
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
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(identity)])
    await db.exec(`set local role ${identity.role}`)
    const result = await db.query<Record<string, unknown>>(sql)
    return { ok: true, rows: result.rows, affected: result.affectedRows ?? 0 }
  } catch (error) {
    return { ok: false, ...describe(error) }
  } finally {
    await db.exec('rollback')
  }
}

function describe(error: unknown): { code: string; message: string } {
  const e = error as { code?: string; message?: string }
  return { code: e.code ?? 'UNKNOWN', message: e.message ?? String(error) }
}
