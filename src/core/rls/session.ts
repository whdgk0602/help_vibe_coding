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

/**
 * 행위자의 역할과 JWT로 쿼리 하나를 실행하고 항상 롤백한다.
 * metadata는 행위자가 스스로 바꾼 user_metadata다.
 * adminSetup은 역할 전환 전에, adminCheck는 롤백 직전에 관리자 권한으로 실행된다.
 */
export async function runAs(
  db: PGlite, actor: Actor, sql: string, adminSetup?: string, adminCheck?: string, metadata?: Record<string, unknown>,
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

function describe(error: unknown): { code: string; message: string } {
  const e = error as { code?: string; message?: string }
  return { code: e.code ?? 'UNKNOWN', message: e.message ?? String(error) }
}
