import type { PGlite } from '@electric-sql/pglite'
import type { Column, TableInfo } from './catalog'
import type { Row } from './seed'
import { ident, literal, tableSql } from './sql'

const MAX_COMBINATIONS = 5000
const MAX_LENGTH = 5000

/** 한 컬럼에 넣어 볼 값. 앞에 있는 것부터 쓴다. */
interface Pool {
  column: Column
  values: (string | null)[]
}

/**
 * CHECK를 해석하지 않고, 후보 값을 만들어 DB에 식을 계산하게 해서 맞는 값을 고른다.
 * known은 외래 키와 주인처럼 바꾸지 않을 값이고, 비울 수 있는 컬럼이면 비워 볼 수는 있다.
 * 행마다 달라야 하는 컬럼이면 n번째로 맞는 값을 쓴다. 맞는 값이 없는 컬럼은 결과에 넣지 않는다.
 */
export async function satisfy(db: PGlite, table: TableInfo, usual: (column: Column) => string[], known: Row, n: number): Promise<Row> {
  const checks = table.checks.map(({ definition }) => ({
    sql: `(${definition.replace(/^CHECK\s*/i, '').replace(/\s+(NOT VALID|NO INHERIT)\b/gi, '')}) is not false`, definition,
    columns: table.columns.filter((column) => !column.generated && mentions(definition, column.name)),
  })).filter(({ columns }) => columns.length > 0)
  const used = [...new Set(checks.flatMap(({ columns }) => columns))]
  const defaults = await defaultsOf(db, table, new Set(used.filter(({ name }) => !(name in known)).map(({ name }) => name)))

  const pools = new Map<Column, Pool>()
  for (const column of used) {
    const own = checks.filter(({ columns }) => columns.includes(column))
    const optional = column.notNull ? [] : [null]
    const dated = /^(date|time)/.test(column.type)
    const values = column.name in known ? [known[column.name]!, ...optional]
      : [defaults[column.name] ?? undefined, ...(dated ? optional : []), ...usual(column), ...hintsFor(column, own.map(({ definition }) => definition).join('\n')), ...(dated ? [] : optional)]
        .filter((value) => value !== undefined)
    const pool = { column, values: [...new Set(values)] }
    const passed = await solve(db, [pool], own.filter(({ columns }) => columns.length === 1).map(({ sql }) => sql))
    if (passed.length > 0) pools.set(column, { column, values: passed.map((row) => row[column.name]!) })
  }

  const found: Row = {}
  for (const group of groupsOf(checks.map(({ columns }) => columns))) {
    const members = group.flatMap((column) => pools.get(column) ?? [])
    if (members.length < group.length) continue
    const sizes = share(members.map(({ values }) => values.length))
    const rows = members.length === 1 ? members[0]!.values.map((value): Row => ({ [members[0]!.column.name]: value }))
      : await solve(db, members.map((pool, i) => ({ ...pool, values: pool.values.slice(0, sizes[i]) })), checks.filter(({ columns }) => columns.length > 1 && group.includes(columns[0]!)).map(({ sql }) => sql))
    // 역할처럼 정해진 값 중에서 고르는 컬럼은 권한이 낮은 앞쪽 값만 쓴다.
    const varies = group.some((column) => !column.enumValues && column.type !== 'boolean' && [table.primaryKey, ...table.uniques].some((key) => key.includes(column.name)))
    const row = rows[varies ? (n - 1) % rows.length : 0]
    // 기본값과 같으면 적지 않는다. 회원에게 그 컬럼을 적을 권한이 없을 수 있다.
    for (const [name, value] of Object.entries(row ?? {})) if (!(name in defaults && defaults[name] === value)) found[name] = value
  }
  return found
}

/** 조합이 너무 많아지지 않게 컬럼마다 쓸 값의 수를 고르게 나눈다. 컬럼이 많으면 뒤쪽 컬럼은 첫 값만 쓴다. */
export function share(available: number[]): number[] {
  const sizes = available.map(() => 1)
  let total = 1
  for (let grown = true; grown;) {
    grown = false
    for (const [i, size] of sizes.entries()) {
      const next = (total / size) * (size + 1)
      if (size >= available[i]! || next > MAX_COMBINATIONS) continue
      sizes[i] = size + 1
      total = next
      grown = true
    }
  }
  return sizes
}

/** 앞쪽 값일수록 먼저 오게, 식을 모두 만족하는 조합을 찾는다. */
async function solve(db: PGlite, pools: Pool[], conditions: string[]): Promise<Row[]> {
  const from = pools.map(({ column, values }, i) => {
    const valid = `(v is null or pg_input_is_valid(v, ${literal(column.type)}))`
    return `(select case when ${valid} then v::${column.type} end as ${ident(column.name)}, v as v${i}, o as o${i}
      from (values ${values.map((value, at) => `(${value === null ? 'null::text' : literal(value)}, ${at})`).join(', ')}) p(v, o) where ${valid}) t${i}`
  })
  const order = pools.map((_, i) => `o${i}`)
  try {
    const { rows } = await db.query<Row>(`select ${pools.map(({ column }, i) => `v${i} as ${ident(column.name)}`).join(', ')} from ${from.join(' cross join ')}
      ${conditions.length > 0 ? `where ${conditions.join(' and ')}` : ''} order by greatest(${order.join(', ')}), ${order.join(' + ')} limit 40`)
    return rows
  } catch {
    return []
  }
}

/** 같은 CHECK에 함께 나오는 컬럼끼리 묶는다. */
function groupsOf(sets: Column[][]): Column[][] {
  const groups: Set<Column>[] = []
  for (const set of sets) {
    const joined = groups.filter((group) => set.some((column) => group.has(column)))
    for (const group of joined) groups.splice(groups.indexOf(group), 1)
    groups.push(new Set([...joined.flatMap((group) => [...group]), ...set]))
  }
  return groups.map((group) => [...group])
}

function mentions(check: string, column: string): boolean {
  const name = column.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}_])${name}(?![\\p{L}\\p{N}_])`, 'u').test(check.replace(/'(?:[^']|'')*'/g, "''"))
}

/** 아무것도 적지 않으면 들어가는 값. 계산할 수 없으면 없는 것으로 둔다. */
export async function defaultsOf(db: PGlite, table: TableInfo, names: Set<string>): Promise<Row> {
  const { rows } = await db.query<{ name: string; value: string }>(
    `select attname as name, pg_get_expr(adbin, adrelid) as value from pg_attrdef join pg_attribute on attrelid = adrelid and attnum = adnum
     where adrelid = ${literal(tableSql(table.name))}::regclass`)
  const defaults: Row = {}
  for (const { name, value } of rows.filter((row) => names.has(row.name))) {
    try {
      defaults[name] = (await db.query<{ value: string | null }>(`select (${value})::text as value`)).rows[0]!.value
    } catch { /* 기본값을 모르면 회원이 권한을 적은 것인지 알 수 없다. */ }
  }
  return defaults
}

/** CHECK에 적힌 숫자와 글자에서 만든 후보. 맞는지는 DB가 확인한다. */
function hintsFor(column: Column, checks: string): string[] {
  const type = column.type.toLowerCase()
  const texts = [...new Set([...checks.matchAll(/'((?:[^']|'')*)'/g)].map((match) => match[1]!.replaceAll("''", "'")))]
  const numbers = [...new Set([...checks.replace(/'(?:[^']|'')*'/g, (text) => (/^'-?\d+(\.\d+)?'$/.test(text) ? text : "''")).matchAll(/-?\d+(?:\.\d+)?/g)].map((match) => Number(match[0])))].slice(0, 12)
  if (/^(small|big)?int|^integer/.test(type)) return numbers.flatMap((n) => [n, n + 1, n - 1, n + 2, n * 2, n * 3]).filter(Number.isSafeInteger).map(String)
  if (/^(numeric|decimal|real|double)/.test(type)) return numbers.flatMap((n) => [n, n + 1, n - 1, n * 2, n / 2]).map(String)
  if (type === 'date' || type.startsWith('timestamp')) return [1, 2, 3, 4, 5, 6].map((month) => `2026-0${month}-01`)
  if (type.startsWith('time')) return ['10:00:00', '11:00:00', '12:00:00', '18:00:00']
  if (type.endsWith('[]')) return ['{1}', '{1,2}', '{1,2,3}', ...texts.map((text) => `{${JSON.stringify(text)}}`)]
  if (type.startsWith('json')) {
    const keys = texts.filter((text) => /^[\w-]+$/.test(text))
    return [...['test', 1, true, {}, []].map((value) => JSON.stringify(Object.fromEntries(keys.map((key) => [key, value])))), '["test"]']
  }
  if (!/^(text|character|citext|varchar|bpchar|name)/.test(type)) return []
  const limit = Number(/\((\d+)\)/.exec(type)?.[1] ?? 0)
  const lengths = [...new Set([limit, ...numbers.flatMap((n) => [n, n + 1])])].filter((n) => Number.isInteger(n) && n > 0 && n <= MAX_LENGTH).toSorted((a, b) => a - b).slice(0, 8)
  const patterns = [1, 3, ...lengths.slice(0, 3)].flatMap((many) => texts.flatMap((text) => [0, 1, 2].flatMap((k) => fromPattern(text, k, many) ?? [])))
  const likes = texts.filter((text) => text.includes('%')).flatMap((text) => ['test', 'demo', 'more'].map((word) => text.replaceAll('%', word).replaceAll('_', 'a')))
  return [...patterns, ...likes, ...lengths.flatMap((length) => ['a', 'b', 'c', 'A', '1'].map((letter) => letter.repeat(length))), ...texts]
}

const CLASSES: Record<string, string> = { d: '0-9', w: 'a-z0-9', S: 'a-z', s: ' ' }
const NAMED: Record<string, string> = { digit: '0-9', alpha: 'a-z', lower: 'a-z', upper: 'A-Z', alnum: 'a-z0-9', space: ' ' }

/** 정규식에 맞는 글자를 만든다. k마다 다른 글자를 고르고, +와 *는 many번 되풀이한다. 모르는 문법이면 null */
export function fromPattern(pattern: string, k: number, many = 1): string | null {
  let at = 0
  const fail = (): never => { throw new Error('모르는 문법') }
  const pick = (ranges: string) => {
    const letters = [...ranges.matchAll(/(.)-(.)|(.)/gsu)].flatMap(([, from, to, one]) => (one !== undefined ? [one]
      : Array.from({ length: Math.max(0, to!.charCodeAt(0) - from!.charCodeAt(0) + 1) }, (_, i) => String.fromCharCode(from!.charCodeAt(0) + i))))
    return letters.length === 0 ? fail() : letters[k % letters.length]!
  }
  const either = (): string => {
    const options = [sequence()]
    while (pattern[at] === '|') { at++; options.push(sequence()) }
    return options[k % options.length]!
  }
  const bracket = (): string => {
    if (pattern[at] === '^') fail()
    let ranges = ''
    for (const start = at; pattern[at] !== ']' || at === start;) {
      if (at >= pattern.length) fail()
      const named = /^\[:(\w+):\]/.exec(pattern.slice(at))
      if (named) ranges += NAMED[named[1]!] ?? fail()
      else if (pattern[at] === '\\') ranges += CLASSES[pattern[at + 1]!] ?? pattern[at + 1]!
      else ranges += pattern[at]
      at += named ? named[0].length : pattern[at] === '\\' ? 2 : 1
    }
    at++
    return pick(ranges)
  }
  const sequence = (): string => {
    let made = ''
    while (at < pattern.length && pattern[at] !== '|' && pattern[at] !== ')') {
      const letter = pattern[at++]!
      if (letter === '^' || letter === '$') continue
      let part = letter
      if (letter === '(') {
        if (pattern.startsWith('?:', at)) at += 2
        else if (pattern[at] === '?') fail()
        part = either()
        if (pattern[at++] !== ')') fail()
      } else if (letter === '[') part = bracket()
      else if (letter === '.') part = pick('a-z')
      else if (letter === '\\') {
        const escaped = pattern[at++] ?? fail()
        part = CLASSES[escaped] ? pick(CLASSES[escaped]) : /[a-z0-9]/i.test(escaped) ? fail() : escaped
      } else if ('*+?{'.includes(letter)) fail()
      const repeat = /^(?:\{(\d+)(?:,\d*)?\}|([*+?]))\??/.exec(pattern.slice(at))
      if (repeat) at += repeat[0].length
      const times = !repeat ? 1 : repeat[1] ? Math.max(1, Number(repeat[1])) : repeat[2] === '?' ? 1 : many
      if (made.length + part.length * times > MAX_LENGTH) fail()
      made += part.repeat(times)
    }
    return made
  }
  try {
    const made = either()
    return at === pattern.length ? made : null
  } catch {
    return null
  }
}
