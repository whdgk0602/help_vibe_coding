import { expect, test } from 'vitest'
import { metadataFunctions, type Policy, type TableInfo } from '../../src/core/rls/catalog'
import { type MetadataFunction, metadataClaims } from '../../src/core/rls/metadata'

const column = (name: string, type = 'text') => ({ name, type, notNull: false, hasDefault: false, generated: false })
const table = (...clauses: (string | Partial<Policy>)[]): TableInfo => ({
  name: 'public.t', rlsEnabled: true, columns: [column('id', 'uuid'), column('user_id', 'uuid'), column('org_id', 'uuid'), column('status')],
  primaryKey: ['id'], uniques: [], checks: [], owner: { column: 'user_id', source: 'fk' },
  policies: clauses.map((clause, i) => ({ name: `p${i}`, command: 'all' as const, roles: ['authenticated'], permissive: true, check: null, using: null, ...(typeof clause === 'string' ? { using: clause } : clause) })),
})
const claims = (clause: string, functions: MetadataFunction[] = []) => metadataClaims(table(clause), 'select', functions)
const get = (name: string) => `((auth.jwt() -> 'user_metadata'::text) ->> '${name}'::text)`
const ADMIN = { role: { value: 'admin' } }

test.each<[string, string, object[]]>([
  ['같음', `(${get('role')} = 'admin'::text)`, [ADMIN]],
  ['select로 감쌈', `(((( SELECT auth.jwt() AS jwt) -> 'user_metadata'::text) ->> 'role'::text) = 'admin'::text)`, [ADMIN]],
  ['경로', `((auth.jwt() #>> '{user_metadata,role}'::text[]) = 'admin'::text)`, [ADMIN]],
  ['깊은 경로', `((((auth.jwt() -> 'user_metadata'::text) -> 'app'::text) ->> 'role'::text) = 'admin'::text)`, [{ 'app.role': { value: 'admin' } }]],
  ['목록', `(${get('role')} = ANY (ARRAY['admin'::text, 'staff'::text]))`, [ADMIN, { role: { value: 'staff' } }]],
  ['불리언', `(${get('is_admin')})::boolean`, [{ is_admin: { value: true } }]],
  ['기본값이 있는 불리언', `COALESCE((${get('is_admin')})::boolean, false)`, [{ is_admin: { value: true } }]],
  ['컬럼과 비교', `(org_id = (${get('org_id')})::uuid)`, [{ org_id: { column: 'org_id' } }]],
  ['컬럼과 비교, 순서 반대', `((${get('org_id')})::uuid = org_id)`, [{ org_id: { column: 'org_id' } }]],
  ['이름 여러 개', `((${get('role')} = 'admin'::text) AND (${get('team')} = 'cs'::text))`, [{ ...ADMIN, team: { value: 'cs' } }]],
  ['행의 상태와 함께', `((${get('role')} = 'editor'::text) AND (status = 'review'::text))`, [{ role: { value: 'editor' } }]],
])('%s', (_name, clause, candidates) => expect(claims(clause)).toEqual({ trusts: true, candidates, complete: true }))

test('회원이 바꿀 수 없는 값과 글자는 보지 않는다', () => {
  for (const clause of [`(((auth.jwt() -> 'app_metadata'::text) ->> 'role'::text) = 'admin'::text)`, `(user_id = auth.uid())`, `(status = 'user_metadata'::text)`])
    expect(claims(clause)).toEqual({ trusts: false, candidates: [], complete: true })
})

test('넣을 값을 모르면 다 시험하지 못했다고 한다', () => {
  expect(claims(`((auth.jwt() -> 'user_metadata'::text) @> '{"role": "admin"}'::jsonb)`)).toEqual({ trusts: true, candidates: [], complete: false })
  expect(claims(`(${get('role')} <> 'guest'::text)`)).toMatchObject({ trusts: true, complete: false })
})

test('후보가 아주 많으면 16개까지만 시험한다', () => {
  const many = Array.from({ length: 40 }, (_, i) => `'r${i}'::text`).join(', ')
  const found = claims(`(${get('role')} = ANY (ARRAY[${many}]))`)
  expect(found.candidates).toHaveLength(16)
  expect(found.complete).toBe(false)
})

test('정책이 부르는 함수만 본다', () => {
  const functions = [{ name: 'public.is_admin', body: `select auth.jwt() -> 'user_metadata' ->> 'role' = 'admin'` }]
  expect(claims('is_admin()', functions)).toEqual({ trusts: true, candidates: [ADMIN], complete: true })
  expect(claims('not_is_admin()', functions).trusts).toBe(false)
  expect(claims('(user_id = auth.uid())', functions).trusts).toBe(false)
})

test('값을 돌려주는 함수는 비교하는 쪽의 값을 쓴다', () => {
  const functions = [{ name: 'public.my_role', body: `select raw_user_meta_data ->> 'role' from auth.users where id = auth.uid()` }]
  expect(claims(`(my_role() = 'admin'::text)`, functions).candidates).toContainEqual(ADMIN)
})

test('수정은 읽기 정책이 믿는 값도 함께 넣는다', () => {
  const t = table({ command: 'select', using: `(${get('team')} = 'cs'::text)` }, { command: 'update', using: `(${get('role')} = 'admin'::text)` })
  expect(metadataClaims(t, 'update', []).candidates).toContainEqual({ ...ADMIN, team: { value: 'cs' } })
  expect(metadataClaims(t, 'delete', []).trusts).toBe(false)
})

test('서로 부르는 함수가 아주 많아도 금방 끝난다', () => {
  const functions = Array.from({ length: 300 }, (_, i) => ({ name: `public.f${i}`, body: `begin ${'perform something; '.repeat(200)} return f${(i + 1) % 300}() or f${(i + 7) % 300}(); end` }))
  const started = performance.now()
  expect(metadataFunctions(functions)).toEqual([])
  const found = metadataFunctions([...functions, { name: 'public.last', body: `select auth.jwt() -> 'user_metadata' ->> 'role' = 'admin'` }, { name: 'app.first', body: 'select public.last()' }])
  expect(found.map(({ name }) => name)).toEqual(['public.last', 'app.first'])
  expect(performance.now() - started).toBeLessThan(2_000)
})
