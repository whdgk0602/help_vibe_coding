import { expect, test } from 'vitest'
import type { Policy, TableInfo } from '../../src/core/rls/catalog'
import { openBranches } from '../../src/core/rls/policy'

const column = (name: string, type: string) => ({ name, type, notNull: false, hasDefault: false, generated: false })
const table: TableInfo = {
  name: 'public.t', rlsEnabled: true, primaryKey: ['id'], uniques: [], checks: [], policies: [], owner: { column: 'user_id', source: 'fk' },
  columns: [column('id', 'integer'), column('user_id', 'uuid'), column('is_public', 'boolean'), column('status', 'text'), column('title', 'text'), column('deleted_at', 'timestamp with time zone'), column('score', 'integer'), column('or', 'boolean')],
}
const branches = (using: string) => {
  const policy: Policy = { name: 'p', command: 'all', roles: ['public'], permissive: true, using, check: null }
  return openBranches(table, policy, 'select').map(({ clause, testable }) => (testable ? clause : `? ${clause}`))
}
const MINE = '(user_id = auth.uid())'

// PostgreSQL이 돌려주는 모양 그대로 쓴다.
test.each([
  ['공개이거나 내 것', `(is_public OR ${MINE})`, ['is_public']],
  ['순서가 반대', `((user_id = ( SELECT auth.uid() AS uid)) OR (status = 'published'::text))`, ["status = 'published'::text"]],
  ['바깥 조건은 갈래에 붙는다', `((is_public OR ${MINE}) AND (deleted_at IS NULL))`, ['is_public and deleted_at IS NULL']],
  ['본인 확인이 붙은 갈래는 뺀다', `(((status = 'draft'::text) AND ${MINE}) OR (status = 'published'::text))`, ["status = 'published'::text"]],
  ['하위 쿼리로 확인하는 갈래는 뺀다', '(is_public OR (EXISTS ( SELECT 1\n   FROM members m\n  WHERE ((m.user_id = auth.uid()) AND (m.ok OR m.admin)))))', ['is_public']],
  ['모르는 함수는 본인 확인일 수 있다', '(is_public OR is_admin())', ['is_public']],
  ['비교 조건', `((score > 100) OR ${MINE})`, ['score > 100']],
  ['로그인 여부는 참으로 본다', '((auth.uid() IS NOT NULL) AND is_public)', ['is_public']],
  ['늘 참이면 넣지 않는다', `(true OR ${MINE})`, []],
  ['로그인만 확인하면 늘 참이다', '(auth.uid() IS NOT NULL)', []],
  ['주인 없는 행', `((user_id IS NULL) OR ${MINE})`, []],
  ['본인 것 중 공개한 것', `(is_public AND ${MINE})`, []],
  ['글자 안의 or와 괄호', `((title = 'a OR (b''s'::text) OR ${MINE})`, ["title = 'a OR (b''s'::text"]],
  ['큰따옴표 컬럼', `("or" OR ${MINE})`, ['"or"']],
  ['범위', `(((score >= 1) AND (score <= 5)) OR ${MINE})`, ['score >= 1 and score <= 5']],
  ['열린 갈래가 여럿', `(is_public OR (status = 'shared'::text) OR ${MINE})`, ['is_public', "status = 'shared'::text"]],
])('%s', (_name, clause, expected) => expect(branches(clause)).toEqual(expected))

test.each([
  ['case', `\nCASE\n    WHEN is_public THEN true\n    ELSE ${MINE}\nEND`],
  ['not', `(NOT ((NOT is_public) AND (user_id <> auth.uid())))`],
  ['is true', `((is_public OR ${MINE}) IS TRUE)`],
])('나눌 수 없는 식은 시험하지 못한 것으로 알린다: %s', (_name, clause) => {
  const [only, ...rest] = branches(clause)
  expect(rest).toEqual([])
  expect(only).toMatch(/^\? /)
  expect(branches(`(${clause} AND ${MINE})`)).toEqual([])
})

test('갈래가 너무 많으면 멈추지 않고 시험하지 못한 것으로 알린다', () => {
  const pair = (i: number) => `((score = ${i}) OR (title = '${i}'::text))`
  const started = performance.now()
  expect(branches(`(${Array.from({ length: 40 }, (_, i) => pair(i)).join(' AND ')})`)).toHaveLength(1)
  expect(branches(`(${Array.from({ length: 5000 }, (_, i) => `(score = ${i})`).join(' OR ')})`)[0]).toMatch(/^\? /)
  expect(branches('('.repeat(3000) + 'is_public' + ')'.repeat(3000))).toEqual(['is_public'])
  expect(performance.now() - started).toBeLessThan(1000)
})
