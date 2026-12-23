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
    const rest = withoutLogin(clause)
    if (/\bselect\b|\bauth\.|current_setting|current_user|session_user/i.test(rest)) return false
    return [...rest.replace(/'(?:[^']|'')*'/g, "''").matchAll(/([a-z_][\w.]*)\s*\(/gi)]
      .every((match) => HARMLESS_CALLS.has(match[1]!.toLowerCase()))
  })
}

/** 행의 상태를 보는 조건이 있으면 그 식, 항상 참이거나 로그인만 확인하면 null */
export function rowCondition(policy: Policy, operation: Operation): string | null {
  const clause = clauseOf(policy, operation)
  if (!clause) return null
  return withoutLogin(clause).replace(/\b(true|and|or)\b|[()\s]/gi, '') === '' ? null : clause
}

const withoutLogin = (clause: string) => LOGIN_ONLY.reduce((text, regex) => text.replace(regex, 'true'), clause)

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
