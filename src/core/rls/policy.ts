import type { Policy, TableInfo } from './catalog'
import type { Row } from './seed'
import type { Operation } from './types'

const LOGIN_ONLY = [
  /\(?\s*(?:\(\s*select\s+)?auth\.(?:uid|jwt|role)\(\)(?:\s+as\s+\w+\s*\))?\s*\)?\s+is\s+not\s+null/gi,
  /\(?\s*(?:\(\s*select\s+)?auth\.role\(\)(?:\s+as\s+\w+\s*\))?\s*\)?\s*=\s*'(?:authenticated|anon)'(?:::text)?/gi,
  /\(?\s*auth\.jwt\(\)\s*->>\s*'role'(?:::text)?\s*\)?\s*=\s*'(?:authenticated|anon)'(?:::text)?/gi,
  /auth\.role\(\)\s*=\s*any\s*\(array\['(?:authenticated|anon)'::text(?:,\s*'(?:authenticated|anon)'::text)*\]\)/gi,
]
const HARMLESS_CALLS = new Set(['now', 'coalesce', 'lower', 'upper', 'length', 'char_length', 'any', 'all', 'array', 'and', 'or', 'not', 'in', 'is'])

/** 작업에 실제로 적용되는 정책 식 */
export function clauseOf(policy: Policy, operation: Operation): string | null {
  return operation === 'insert' ? (policy.check ?? policy.using) : policy.using
}

/** 외부 역할의 이 작업에 적용되는 허용 정책 */
export function policiesFor(table: TableInfo, operation: Operation): Policy[] {
  return table.policies.filter((policy) => policy.permissive && (policy.command === operation || policy.command === 'all') &&
    policy.roles.some((role) => role === 'public' || role === 'anon' || role === 'authenticated'))
}

/**
 * 누가 요청했는지 구분하지 않는 정책. 항상 참, 로그인 여부, 행의 상태만 보는 식이 해당한다.
 * 하위 쿼리나 사용자 함수가 있으면 팀·관리자 정책일 수 있으므로 제외한다.
 */
export function openPolicies(table: TableInfo, operation: Operation): Policy[] {
  return policiesFor(table, operation).filter((policy) => {
    const clause = clauseOf(policy, operation)
    if (clause === null) return false
    return !mayAskWho(withoutLogin(clause))
  })
}

/** 요청한 사람을 확인할 수 있는 식인지. 모르는 함수는 그럴 수 있다고 본다. */
function mayAskWho(text: string): boolean {
  if (/\bselect\b|\bauth\.|current_setting|current_user|session_user/i.test(text)) return true
  return [...text.replace(/'(?:[^']|'')*'/g, "''").matchAll(/([a-z_][\w.]*)\s*\(/gi)]
    .some((match) => !HARMLESS_CALLS.has(match[1]!.toLowerCase()))
}

export interface Branch {
  /** 이 조건만 맞으면 누구에게나 열린다. */
  clause: string
  /** false면 식을 나누지 못해 어떤 상태를 시험할지 알 수 없다. */
  testable: boolean
}

const MAX_BRANCHES = 16

/**
 * 정책을 "이 중 하나만 맞으면 통과"하는 갈래로 나눠, 요청한 사람을 보지 않는 것만 돌려준다.
 * 예: "is_public or user_id = auth.uid()" → is_public
 * 늘 참인 갈래와 주인 없는 행에만 해당하는 갈래는 뺀다.
 */
export function openBranches(table: TableInfo, policy: Policy, operation: Operation): Branch[] {
  const clause = clauseOf(policy, operation)
  if (clause === null) return []
  const branches = branchesOf(clause, table)
  if (branches === 'too many') return [{ clause, testable: false }]
  return branches.filter(({ parts }) => parts.length > 0).map(({ parts, mixed }) => ({ clause: parts.join(' and '), testable: !mixed }))
}

interface Parts {
  parts: string[]
  mixed: boolean
}

/** 요청한 사람을 확인하는 갈래는 무엇과 묶여도 열리지 않으므로 바로 버린다. */
function branchesOf(clause: string, table: TableInfo): Parts[] | 'too many' {
  const text = unwrap(clause)
  const either = splitAt(text, 'or')
  if (either.length > 1) {
    const all: Parts[] = []
    for (const part of either) {
      const found = branchesOf(part, table)
      if (found === 'too many') return found
      all.push(...found)
      if (all.length > MAX_BRANCHES) return 'too many'
    }
    return all
  }
  const every = splitAt(text, 'and')
  if (every.length > 1) {
    const found = every.map((part) => branchesOf(part, table))
    if (found.some((part) => part.length === 0)) return []
    let all: Parts[] = [{ parts: [], mixed: false }]
    for (const part of found) {
      if (part === 'too many' || all.length * part.length > MAX_BRANCHES) return 'too many'
      all = all.flatMap((a) => part.map((b) => ({ parts: [...a.parts, ...b.parts], mixed: a.mixed || b.mixed })))
    }
    return all
  }
  if (/^(false|null)(::boolean)?$/i.test(text)) return []
  if (unwrap(withoutLogin(text)).toLowerCase() === 'true') return [{ parts: [], mixed: false }]
  if (mayAskWho(text)) return /\b(and|or|case)\b/i.test(withoutSubqueries(text)) ? [{ parts: [text], mixed: true }] : []
  if (table.owner && table.owner.column in stateFor(text, table)) return []
  return [{ parts: [text], mixed: false }]
}

/** 괄호, 따옴표, CASE 바깥에 있는 글자와 단어만 차례로 돌려준다. */
function* outside(text: string): Generator<{ token: string; at: number; depth: number }> {
  let depth = 0
  for (const match of text.matchAll(/'(?:[^']|'')*'|"(?:[^"]|"")*"|[a-z_]\w*|[()]/gi)) {
    const token = match[0].toLowerCase()
    if (token === ')' || token === 'end') depth--
    yield { token, at: match.index, depth }
    if (token === '(' || token === 'case') depth++
  }
}

export function splitAt(text: string, word: 'and' | 'or'): string[] {
  const parts: string[] = []
  let from = 0
  for (const { token, at, depth } of outside(text)) {
    if (depth !== 0 || token !== word) continue
    parts.push(text.slice(from, at))
    from = at + word.length
  }
  return [...parts, text.slice(from)]
}

/** 식 전체를 감싼 괄호를 벗긴다. */
export function unwrap(clause: string): string {
  const text = clause.trim()
  const opened: number[] = []
  const closedAt = new Map<number, number>()
  for (const { token, at } of outside(text)) {
    if (token === '(') opened.push(at)
    else if (token === ')') closedAt.set(opened.pop() ?? -1, at)
  }
  let [from, to] = [0, text.length]
  while (closedAt.get(from) === to - 1) {
    from++
    to--
    while (/\s/.test(text[from] ?? '')) from++
    while (/\s/.test(text[to - 1] ?? '')) to--
  }
  return text.slice(from, to)
}

function closing(text: string, open: number): number {
  for (const { token, at, depth } of outside(text.slice(open))) if (token === ')' && depth === 0) return open + at
  return -1
}

function withoutSubqueries(text: string): string {
  let rest = text.replace(/'(?:[^']|'')*'/g, "''")
  for (let match = /\(\s*select\b/i.exec(rest); match; match = /\(\s*select\b/i.exec(rest)) {
    const close = closing(rest, match.index)
    if (close < 0) break
    rest = `${rest.slice(0, match.index)}''${rest.slice(close + 1)}`
  }
  return rest
}

/** 행의 상태를 보는 조건이 있으면 그 식, 항상 참이거나 로그인만 확인하면 null */
export function rowCondition(policy: Policy, operation: Operation): string | null {
  const clause = clauseOf(policy, operation)
  if (!clause) return null
  return withoutLogin(clause).replace(/\b(true|and|or)\b|[()\s]/gi, '') === '' ? null : clause
}

export const withoutLogin = (clause: string) => LOGIN_ONLY.reduce((text, regex) => text.replace(regex, 'true'), clause)

/** 정책 조건을 만족할 만한 행의 상태. 예: "status = 'published'" → { status: 'published' } */
export function stateFor(clause: string, table: TableInfo): Row {
  const text = clause.replace(/[()]/g, ' ').replace(/::(character varying|timestamp with(out)? time zone|"[^"]+"|[\w.]+)(\[\])?/g, '')
  const state: Row = {}
  for (const column of table.columns) {
    if (column.generated) continue
    const name = column.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const at = String.raw`(?<![\w"'.])"?${name}"?(?![\w"'])`
    const find = (rest: string) => new RegExp(at + rest, 'i').exec(text)
    if (!find('')) continue
    const isTime = /^(date|timestamp)/.test(column.type)
    const equal = find(String.raw`\s*=\s*(?:any\s+array\[\s*)?'((?:[^']|'')*)'`)
    if (find(String.raw`\s+is\s+null`)) state[column.name] = null
    else if (equal) state[column.name] = equal[1]!.replaceAll("''", "'")
    else if (isTime && find(String.raw`\s*>=?\s*(now|current)`)) state[column.name] = '2099-01-01'
    else if (isTime) state[column.name] = '2000-01-01'
    else if (column.type === 'boolean')
      state[column.name] = new RegExp(String.raw`\bnot\s+${at}`, 'i').test(text) || find(String.raw`\s*(=|is)\s*false`) ? 'false' : 'true'
  }
  return state
}
