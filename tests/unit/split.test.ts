import { expect, test } from 'vitest'
import { splitSql } from '../../src/core/rls/split'

test.each([
  ['문자열 안의 세미콜론', `select ';'; select 2`, 2],
  ['주석 안의 세미콜론', `-- 한글; 주석\nselect 1; /* a; /* b; */ */ select 2;`, 2],
  ['달러 인용', `create function f() returns int language sql as $fn$ select 1; $fn$; select 2`, 2],
  ['E 문자열과 큰따옴표', `select E'it\\'s;'; select "a;b" from t`, 2],
  ['일반 문자열의 역슬래시', `select 'a\\'; select 2`, 2],
  ['BEGIN ATOMIC', `create function f() returns int language sql begin atomic select case when true then 1 end; select 2; end; select 3`, 2],
  ['매개변수의 달러는 인용이 아님', `select a$b$c; select 2`, 2],
  ['빈 문장', `  ;; -- 끝`, 0],
  ['pg_dump의 psql 명령과 COPY 데이터', `\\restrict abc\ncopy t (a) from stdin;\n1;2\n\\.\nselect 1;`, 2],
])('%s', (_name, sql, count) => expect(splitSql(sql)).toHaveLength(count))

test('첫 토큰의 줄 번호를 기록한다', () => {
  expect(splitSql('-- 가\n\nselect 1;\nselect 2').map((s) => s.line)).toEqual([3, 4])
})
