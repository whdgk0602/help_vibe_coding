import type { PGlite } from '@electric-sql/pglite'
import { installCompat } from './compat'
import { type RunResult, runAs } from './session'
import { literal } from './sql'
import { USER_A, USER_B } from './types'

export interface SmokeResult {
  openB: number
  fixedB: number
  fixedA: number
}

/** M0 확인용: RLS가 없을 때와 소유자 정책을 적용한 뒤에 A의 행이 몇 개 보이는지 센다. */
export async function smoke(db: PGlite): Promise<SmokeResult> {
  await installCompat(db, 'legacy')
  await db.exec(`
    create table profiles(id uuid primary key references auth.users, phone text);
    insert into auth.users(id) values (${literal(USER_A)}), (${literal(USER_B)});
    insert into profiles values (${literal(USER_A)}, '010-0000-0001'), (${literal(USER_B)}, '010-0000-0002');`)

  const readA = `select * from profiles where id = ${literal(USER_A)}`
  const openB = count(await runAs(db, 'userB', readA))

  await db.exec(`
    alter table profiles enable row level security;
    create policy own on profiles for all to authenticated
      using (auth.uid() = id) with check (auth.uid() = id);`)
  return {
    openB,
    fixedB: count(await runAs(db, 'userB', readA)),
    fixedA: count(await runAs(db, 'userA', 'select * from profiles')),
  }
}

function count(result: RunResult): number {
  if (!result.ok) throw new Error(`${result.code}: ${result.message}`)
  return result.rows.length
}
