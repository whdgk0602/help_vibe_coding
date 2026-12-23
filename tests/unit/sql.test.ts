import { expect, test } from 'vitest'
import { ident, literal } from '../../src/core/rls/sql'

test('식별자와 문자열을 안전하게 인용한다', () => {
  expect(ident('Order')).toBe('"Order"')
  expect(ident('a"b')).toBe('"a""b"')
  expect(literal("it's")).toBe("'it''s'")
})
