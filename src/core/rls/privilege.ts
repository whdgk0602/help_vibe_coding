import { type Catalog, comparesOwner, type SqlFunction, type TableInfo } from './catalog'
import { calledNames } from './metadata'
import { clauseOf, policiesFor, splitAt, unwrap } from './policy'
import { allowedValues, type Row } from './seed'
import type { Operation } from './types'

/** 정책이 이 테이블에 적힌 값을 보고 권한을 정한다. */
export interface PrivilegeSource {
  table: string
  /** 회원의 행에 넣어 볼 값. 실제로 열리는지는 공격으로 확인한다. */
  candidates: Row[]
  /** 권한을 정하지만 어떤 값을 넣어야 하는지 모르는 컬럼 */
  unclear: string[]
  /** false면 시험하지 못하는 값이 남아 있다. */
  complete: boolean
}

const MAX_CANDIDATES = 8
const LITERAL = String.raw`'((?:[^']|'')*)'`
const NAME = String.raw`(?:"[^"]+"|[\p{L}_][\p{L}\p{N}_$]*)`
const RELATION = String.raw`\s*\(*\s*(?:only\s+)?(${NAME}(?:\s*\.\s*${NAME})?)(?:\s+(?:as\s+)?(${NAME}))?`
const NOT_ALIAS = /^(where|on|join|inner|left|right|full|cross|natural|using|order|group|having|limit|union|into|for|as)$/i

/** 이 작업의 정책이 권한을 정할 때 보는 테이블과, 권한을 얻을 만한 값을 찾는다. */
export function privilegeSources(table: TableInfo, operation: Operation, catalog: Catalog, settled: Settled = NOTHING): PrivilegeSource[] {
  const own = sourcesFor(table, operation, catalog, settled)
  if (operation !== 'update' && operation !== 'delete') return own
  // 수정과 삭제는 읽을 수 있는 행에만 된다.
  const read = sourcesFor(table, 'select', catalog, settled)
  return merge([...own.map((source) => {
    const other = read.find((r) => r.table === source.table)
    return other ? { ...source, candidates: [...source.candidates.flatMap((a) => other.candidates.map((b) => ({ ...b, ...a }))), ...source.candidates] } : source
  }), ...read])
}

/** 회원이 지금 값으로 이미 통과하는 조건. 값을 바꿔도 얻는 것이 없다. */
export type Settled = ReadonlySet<string>
const NOTHING: Settled = new Set()

/** 정책 식을 and와 or로 나눈 조건 중 다른 테이블이나 함수를 보는 것 */
export function conditionsOf(table: TableInfo, operation: Operation): string[] {
  const split = (clause: string): string[] => {
    const text = unwrap(clause)
    const parts = [splitAt(text, 'or'), splitAt(text, 'and')].find((all) => all.length > 1)
    return parts ? parts.flatMap(split) : /\(/.test(text) ? [text] : []
  }
  return policiesFor(table, operation).flatMap((policy) => [clauseOf(policy, operation), operation === 'update' ? policy.check : null].flatMap((clause) => (clause ? split(clause) : [])))
}

/** 이미 통과하는 조건을 뺀 식. 남는 조건이 없으면 빈 글자 */
function unsettled(clause: string, settled: Settled): string {
  if (settled.size === 0) return clause
  const text = unwrap(clause)
  const either = splitAt(text, 'or')
  if (either.length > 1) {
    const rest = either.map((part) => unsettled(part, settled))
    return rest.includes('') ? '' : rest.map((part) => `(${part})`).join(' or ')
  }
  const every = splitAt(text, 'and')
  if (every.length > 1) return every.map((part) => unsettled(part, settled)).filter(Boolean).map((part) => `(${part})`).join(' and ')
  return settled.has(text) ? '' : text
}

function sourcesFor(table: TableInfo, operation: Operation, catalog: Catalog, settled: Settled): PrivilegeSource[] {
  return merge(policiesFor(table, operation).flatMap((policy) => {
    const clause = clauseOf(policy, operation)
    if (clause === null || requiresOwner(clause, table)) return []
    const texts = [clause, ...(operation === 'update' && policy.check ? [policy.check] : [])].map((text) => unsettled(text, settled)).filter(Boolean)
    return texts.length > 0 ? sourcesIn(texts.join('\n;\n'), catalog) : []
  }))
}

function merge(all: PrivilegeSource[]): PrivilegeSource[] {
  return [...new Set(all.map((source) => source.table))].map((table) => {
    const same = all.filter((source) => source.table === table)
    const unique = [...new Map(same.flatMap((s) => s.candidates).map((row) => [JSON.stringify(Object.entries(row).toSorted()), row])).values()]
    const unclear = [...new Set(same.flatMap((s) => s.unclear))]
    return { table, candidates: unique.slice(0, MAX_CANDIDATES), unclear, complete: unclear.length === 0 && unique.length <= MAX_CANDIDATES && same.every((s) => s.complete) }
  })
}

/** 자기 행이어야만 통과하는 식. 권한을 얻어도 남의 행은 열리지 않는다. */
export function requiresOwner(clause: string, table: TableInfo): boolean {
  const text = unwrap(clause)
  const every = splitAt(text, 'and')
  if (splitAt(text, 'or').length > 1 || !table.owner) return false
  return every.length > 1 ? every.some((part) => requiresOwner(part, table)) : comparesOwner(text, table.owner.column)
}

export interface Source {
  /** 형 변환을 지운 식 */
  text: string
  /** 글자 값을 가려 컬럼 이름으로 오해하지 않게 한 것. 길이는 text와 같다. */
  masked: string
  /** 별칭이나 이름 → 테이블. 빈 글자는 앞에 아무것도 없는 컬럼의 테이블 */
  relations: Map<string, string>
  isFunction: boolean
}

/** 요청한 회원을 확인하는 식 */
export const asksWho = (text: string) => /\bauth\.|current_setting|current_user|session_user/i.test(text)

/** 식과, 식이 부르는 함수의 본문. of는 식이 붙은 테이블이다. */
export function readSources(clause: string, catalog: Catalog, of?: TableInfo): Source[] {
  return [clause, ...reachedFrom(clause, catalog.functions)].map((sql, i): Source => {
    const text = sql.replace(/('(?:[^']|'')*')|::(?:character varying|double precision|"[^"]+"|[\w.]+)(?:\([\d,\s]*\))?(?:\[\])?/g, (_, value?: string) => value ?? '')
    const masked = text.replace(/'(?:[^']|'')*'/g, (value) => `'${'\0'.repeat(value.length - 2)}'`)
    const relations = relationsIn(masked, catalog)
    if (of && i === 0) for (const name of ['', of.name.slice('public.'.length)]) if (!relations.has(name)) relations.set(name, of.name)
    return { text, masked, relations, isFunction: i > 0 }
  })
}

function sourcesIn(clause: string, catalog: Catalog): PrivilegeSource[] {
  const read = readSources(clause, catalog)
  return catalog.tables.flatMap((table) => {
    if (!table.owner || !read.some(({ relations }) => [...relations.values()].includes(table.name))) return []
    const source = valuesIn(read, table)
    return source.candidates.length > 0 || source.unclear.length > 0 ? [source] : []
  })
}

/** 식이 부르는 함수와, 그 함수가 부르는 함수의 본문 */
function reachedFrom(clause: string, functions: SqlFunction[]): string[] {
  const names = calledNames(clause)
  const found = new Set<SqlFunction>()
  // Set은 도는 동안 더한 이름도 이어서 돈다.
  for (const name of names) for (const f of functions) if (f.shortName === name && !found.has(f)) {
    found.add(f)
    for (const next of f.called) names.add(next)
  }
  return [...found].map(({ body }) => body)
}

function relationsIn(sql: string, catalog: Catalog): Map<string, string> {
  const relations = new Map<string, string>()
  const next = new RegExp(String.raw`,${RELATION}`, 'iuy')
  for (const start of sql.matchAll(new RegExp(String.raw`\b(?:from|join)\b${RELATION}`, 'giu'))) {
    let end = start.index + start[0].length
    for (let match: RegExpExecArray | null = start; match; match = next.exec(sql)) {
      if (match !== start) end = next.lastIndex
      const name = match[1]!.split('.').map((part) => nameOf(part.trim())).at(-1)!
      const alias = match[2] && !NOT_ALIAS.test(match[2]) ? nameOf(match[2]) : name
      const table = catalog.tables.find((t) => t.name === `public.${name}`)
      if (table) relations.set(alias, table.name)
      else relations.set(alias, '')
      if (match[2] && NOT_ALIAS.test(match[2])) break
      next.lastIndex = end
    }
  }
  return relations
}

const nameOf = (text: string) => (text.startsWith('"') ? text.slice(1, -1) : text.toLowerCase())

type Use = { values: string[] } | 'unknown' | 'returned'

/** 이 테이블의 컬럼 중 식에서 비교하거나 꺼내 쓰는 것과, 통과할 만한 값 */
export function valuesIn(sources: Source[], table: TableInfo): PrivilegeSource {
  const direct = new Set<string>()
  const uses = table.columns.filter((column) => !column.generated && column.name !== table.owner?.column && !(table.primaryKey.length === 1 && table.primaryKey[0] === column.name))
    .map((column) => {
      const found = sources.flatMap((source) => usesOf(column.name, column.type, source, table))
      const values = [...new Set(found.flatMap((use) => (typeof use === 'object' ? use.values : [])))]
      if (!['boolean'].includes(column.type)) for (const value of values) direct.add(value)
      return { column, found, values }
    }).filter(({ found }) => found.length > 0)

  // 함수가 돌려준 값이나 받은 값과 비교하면, 식에 나온 다른 글자가 그 값일 수 있다.
  const elsewhere = [...new Set(sources.flatMap(({ text }) => [...text.matchAll(new RegExp(LITERAL, 'g'))].map((match) => unquote(match[1]!))))]
    .filter((value) => value !== '' && value.length <= 40 && !direct.has(value))
  let candidates: Row[] = [{}]
  const unclear: string[] = []
  for (const { column, found, values } of uses) {
    const allowed = (column.enumValues ?? allowedValues(table.checks, column.name)).toReversed()
    const guessed = found.includes('returned') && (allowed.length > 0 || /^(text|character|citext|name)/.test(column.type))
      ? elsewhere.filter((value) => allowed.length === 0 || allowed.includes(value)) : []
    const options = values.length > 0 ? values : guessed.length > 0 ? guessed : allowed
    if (options.length === 0) unclear.push(column.name)
    else candidates = candidates.flatMap((row) => options.map((value) => ({ ...row, [column.name]: value }))).slice(0, MAX_CANDIDATES + 1)
  }
  return { table: table.name, candidates: candidates.filter((row) => Object.keys(row).length > 0), unclear, complete: unclear.length === 0 }
}

function usesOf(column: string, type: string, { text, masked, relations, isFunction }: Source, table: TableInfo): Use[] {
  if (![...relations.values()].includes(table.name)) return []
  const escaped = column.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const at = new RegExp(String.raw`(?<![\p{L}\p{N}_"'.$])(?:(${NAME})\s*\.\s*)?(?:"${escaped}"|${escaped})(?![\p{L}\p{N}_"$]|\s*\()`, 'giu')
  return [...masked.matchAll(at)].flatMap((match): Use[] => {
    // 정책 식에서 앞에 테이블이 없는 이름은 공격할 행의 컬럼이다.
    const from = match[1] ? relations.get(nameOf(match[1])) : relations.get('') ?? (isFunction ? table.name : '')
    if (from !== table.name && !(from === undefined && isFunction)) return []
    const use = useAt(text.slice(0, match.index), text.slice(match.index + match[0].length), type, isFunction)
    return use ? [use] : []
  })
}

function useAt(before: string, after: string, type: string, isFunction: boolean): Use | undefined {
  if (/^\s*:=/.test(after)) return undefined
  const list = /^[\s)]*=\s*any\s*\(+\s*array\s*\[([^\]]*)\]/i.exec(after) ?? /^[\s)]*\bin\s*\(((?:\s*'(?:[^']|'')*'\s*,?)+)\)/i.exec(after)
  if (list) return { values: [...list[1]!.matchAll(new RegExp(LITERAL, 'g'))].map((match) => unquote(match[1]!)) }
  const equal = new RegExp(String.raw`^[\s)]*=[\s(]*${LITERAL}`).exec(after) ?? new RegExp(String.raw`${LITERAL}[\s)]*=[\s(]*$`).exec(before)
  if (equal) return { values: [unquote(equal[1]!)] }
  const number = /^[\s)]*(=|>=|>)[\s(]*(\d+)\b/.exec(after)
  if (number) return { values: [String(Number(number[2]) + (number[1] === '>' ? 1 : 0))] }
  if (/^[\s)]*is\s+null\b/i.test(after)) return undefined
  if (type === 'boolean') {
    const no = /^[\s)]*(=\s*false|is\s+(false|not\s+true))\b/i.test(after) !== /\bnot[\s(]*$/i.test(before)
    return { values: [String(!no)] }
  }
  if (/^[\s)]*(=|<>|!=|<|>|~|@>|&&|(not\s+)?(in|i?like)\b|is\b)/i.test(after) || /(=|<>|!=|<|>|~|@>|<@|&&)[\s(]*$/.test(before))
    return isFunction && /^[\s)]*=/.test(after) ? 'returned' : 'unknown'
  return /\b(select|distinct|return|coalesce)[\s(]*$/i.test(before) || /^[\s)]*(,|into\b|from\b)/i.test(after) ? 'returned' : undefined
}

const unquote = (text: string) => text.replaceAll("''", "'")
