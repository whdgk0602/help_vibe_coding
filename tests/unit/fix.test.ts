import { describe, expect, test } from 'vitest'
import { scan, verifyFix } from '../../src/core/rls/scan'

const T = 'public.profiles'
const files = (sql: string) => [{ path: '01.sql', content: sql }]
const profiles = 'create table profiles(id uuid primary key references auth.users, phone text);\n'
const rls = 'alter table profiles enable row level security;\n'
const ownPolicy = 'create policy own on profiles for all to authenticated using (auth.uid() = id) with check (auth.uid() = id);'

async function check(sql: string, fixSql?: string, table = T) {
  const before = await scan(files(sql))
  const proposed = before.findings.map((f) => (f.id.endsWith(`:${table}`) ? f.fix?.sql : undefined)).find(Boolean)
  return { before, proposed, result: await verifyFix(files(sql), table, fixSql ?? proposed!, before) }
}

describe('제안한 수정', () => {
  test('RLS가 꺼진 테이블을 고친다', async () => {
    const { proposed, result } = await check(profiles)
    expect(proposed).toContain('enable row level security')
    expect(result).toMatchObject({ fixed: true, attacksBlocked: true, ownerPreserved: true, lostAccess: [] })
  })
  test('넓은 정책을 교체한다', async () => {
    const { proposed, result } = await check(`${profiles}${rls}create policy "모두 허용" on profiles for all using (true) with check (true);`)
    expect(proposed).toContain('drop policy if exists "모두 허용"')
    expect(result).toMatchObject({ fixed: true, lostAccess: [] })
  })
  test('로그인만 확인하는 정책을 교체한다', async () => {
    const { result } = await check(`${profiles}${rls}create policy p on profiles for select to authenticated using (auth.uid() is not null);`)
    expect(result.fixed).toBe(true)
  })
  test('쓰기만 고칠 때 공개 읽기는 유지한다', async () => {
    const sql = 'create table posts(id int primary key, user_id uuid references auth.users, title text);'
    const { proposed, result } = await check(sql, undefined, 'public.posts')
    expect(proposed).toMatch(/for select[\s\S]*using \(true\)/)
    expect(result.fixed).toBe(true)
    expect(result.after.find((a) => a.actor === 'anon' && a.operation === 'select')?.outcome).toBe('allowed')
  })
  test('text 소유자 컬럼과 특이한 이름도 고친다', async () => {
    const sql = `create table "Order"(id int primary key, "userId" text, email text); alter table "Order" enable row level security;
      create policy a on "Order" for insert with check (auth.uid()::text = "userId"); create policy b on "Order" for select using (true);`
    expect((await check(sql, undefined, 'public.Order')).result.fixed).toBe(true)
  })
})

describe('잘못된 수정을 걸러낸다', () => {
  const broad = `${profiles}${rls}create policy p on profiles for all using (true) with check (true);`
  test('정책만 추가하면 여전히 뚫린다', async () =>
    expect((await check(broad, ownPolicy)).result).toMatchObject({ fixed: false, attacksBlocked: false, ownerPreserved: true }))
  test('막기만 하고 정상 사용을 깨면 실패다', async () =>
    expect((await check(profiles, rls)).result).toMatchObject({
      fixed: false, attacksBlocked: true, ownerPreserved: false, lostAccess: ['select', 'insert', 'update', 'delete'] }))
  test('SQL 오류면 실패이고 이유를 알려준다', async () =>
    expect((await check(profiles, 'alter tabel x')).result).toMatchObject({ fixed: false, error: expect.stringContaining('syntax') }))
})

test('원래 안 되던 작업은 수정 후 실패로 보지 않는다', async () => {
  const { before, result } = await check(`${profiles}${rls}create policy r on profiles for select using (true);`)
  expect(before.attacks.find((a) => a.actor === 'userA' && a.operation === 'delete')?.outcome).toBe('blocked')
  expect(result).toMatchObject({ fixed: true, lostAccess: [] })
})
