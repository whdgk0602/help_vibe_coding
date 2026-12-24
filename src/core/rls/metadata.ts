import type { Policy, TableInfo } from './catalog'
import { policiesFor } from './policy'
import type { Operation } from './types'

/** user_metadata를 보는 함수. body에는 그 함수가 부르는 함수의 본문도 들어 있다. */
export interface MetadataFunction {
  name: string
  body: string
}

/** 이름 → 넣을 값. column은 공격할 행에 있는 그 컬럼의 값을 넣으라는 뜻이다. 깊은 이름은 점으로 잇는다. */
export type Claims = Record<string, { value: string | boolean } | { column: string }>

export interface MetadataClaims {
  /** 회원이 스스로 바꿀 수 있는 user_metadata로 접근을 정한다. */
  trusts: boolean
  candidates: Claims[]
  /** false면 어떤 값을 넣어야 열리는지 다 알지 못한다. */
  complete: boolean
}

const MAX_CANDIDATES = 16
const SOURCE = /(?:->>?|,)\s*'user_metadata'|'\{user_metadata\b|\braw_user_meta_data\b/i
const NONE: MetadataClaims = { trusts: false, candidates: [], complete: true }

export const mentionsMetadata = (text: string) => SOURCE.test(withoutComments(text))

export const withoutComments = (sql: string) => sql.replace(/'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g, (token) => (token.startsWith("'") ? token : ' '))

/** 식이 부르는 함수 중 user_metadata를 보는 것 */
export function calledFunctions(text: string, functions: MetadataFunction[]): MetadataFunction[] {
  const called = calledNames(text)
  return functions.filter(({ name }) => called.has(shortName(name)))
}

/** 식에서 괄호 앞에 나온 이름. 스키마는 뺀다. */
export const calledNames = (text: string) => new Set([...text.matchAll(/(?:"([^"]+)"|([\p{L}_][\p{L}\p{N}_$]*))\s*\(/gu)].map((match) => match[1] ?? match[2]!.toLowerCase()))
export const shortName = (name: string) => name.slice(name.indexOf('.') + 1)

const clausesOf = (policy: Policy, operation: Operation) =>
  [...new Set(operation === 'insert' ? [policy.check ?? policy.using] : operation === 'update' ? [policy.using, policy.check] : [policy.using])]
    .filter((clause) => clause !== null).join('\n;\n')

/** 이 작업에서 user_metadata를 믿는 허용 정책 */
export function trustingPolicies(table: TableInfo, operation: Operation, functions: MetadataFunction[]): Policy[] {
  return policiesFor(table, operation).filter((policy) => {
    const text = clausesOf(policy, operation)
    return mentionsMetadata(text) || calledFunctions(text, functions).length > 0
  })
}

/** 정책이 믿는 user_metadata의 이름과, 정책을 통과할 만한 값을 찾는다. 실제로 열리는지는 공격으로 확인한다. */
export function metadataClaims(table: TableInfo, operation: Operation, functions: MetadataFunction[]): MetadataClaims {
  const own = join(trustingPolicies(table, operation, functions).map((policy) => claimsOf(clausesOf(policy, operation), table, functions)))
  if (!own.trusts || (operation !== 'update' && operation !== 'delete')) return own
  // 수정과 삭제는 읽을 수 있는 행에만 된다.
  const read = metadataClaims(table, 'select', functions).candidates
  return limit({ ...own, candidates: [...own.candidates, ...own.candidates.flatMap((a) => read.map((b) => ({ ...b, ...a })))] })
}

const join = (all: MetadataClaims[]): MetadataClaims => (all.length === 0 ? NONE
  : limit({ trusts: true, candidates: all.flatMap((one) => one.candidates), complete: all.every((one) => one.complete) }))

function limit({ trusts, candidates, complete }: MetadataClaims): MetadataClaims {
  const unique = [...new Map(candidates.map((claims) => [JSON.stringify(Object.entries(claims).toSorted()), claims])).values()]
  return { trusts, candidates: unique.slice(0, MAX_CANDIDATES), complete: complete && unique.length <= MAX_CANDIDATES }
}

const LITERAL = String.raw`'((?:[^']|'')*)'`
const ACCESS = new RegExp(String.raw`(?:'user_metadata'|\braw_user_meta_data\b)((?:[\s)]*->>?\s*'[^']+')+)|#>>?\s*'\{user_metadata,([^}']+)\}'|\braw_user_meta_data[\s)]*#>>?\s*'\{([^}']+)\}'`, 'gi')

function claimsOf(clause: string, table: TableInfo, functions: MetadataFunction[]): MetadataClaims {
  // 불리언으로 쓰는 곳만 표시해 두고 나머지 형 변환은 지운다.
  const text = withoutComments([clause, ...calledFunctions(clause, functions).map(({ body }) => body)].join('\n;\n'))
    .replace(/::bool(ean)?\b/gi, ' @bool ').replace(/::(character varying|double precision|"[^"]+"|[\w.]+)(\([\d,\s]*\))?(\[\])?/g, '')
  const found = new Map<string, Claims[string][]>()
  const unclear = new Set<string>()
  let seen = 0
  for (const match of text.matchAll(ACCESS)) {
    seen++
    const steps = match[1] ? [...match[1].matchAll(/'([^']+)'/g)].map((step) => step[1]!) : (match[2] ?? match[3]!).split(',').map((step) => step.trim())
    const name = steps.join('.')
    const values = comparedWith(text.slice(0, match.index), text.slice(match.index + match[0].length), table)
    if (values.length === 0) unclear.add(name)
    found.set(name, [...(found.get(name) ?? []), ...values])
  }
  // 값을 돌려주기만 하는 함수처럼 바로 비교하지 않으면, 식에 나온 값을 차례로 넣어 본다.
  const anywhere = [{ value: true }, ...literalsIn(text)]
  let candidates: Claims[] = found.size === 0 ? [] : [{}]
  for (const [name, values] of found) {
    const options = values.length > 0 ? values : anywhere
    candidates = candidates.flatMap((claims) => options.map((value) => ({ ...claims, [name]: value }))).slice(0, MAX_CANDIDATES * 4)
  }
  const mentions = text.match(new RegExp(SOURCE, 'gi'))?.length ?? 0
  return limit({ trusts: true, candidates, complete: found.size > 0 && unclear.size === 0 && seen >= mentions })
}

/** 바로 앞이나 뒤에서 비교하는 값 */
function comparedWith(before: string, after: string, table: TableInfo): Claims[string][] {
  const list = /^[\s)]*=\s*any\s*\(+\s*array\s*\[([^\]]*)\]/i.exec(after) ?? /^[\s)]*\bin\s*\(((?:\s*'(?:[^']|'')*'\s*,?)+)\)/i.exec(after)
  if (list) return [...list[1]!.matchAll(new RegExp(LITERAL, 'g'))].map((m) => ({ value: unquote(m[1]!) }))
  const equal = new RegExp(String.raw`^[\s)]*=[\s(]*(?:${LITERAL}|(true)\b|(?:\w+\.)?"?(\w+)"?)`, 'i').exec(after)
  if (equal?.[1] !== undefined) return [{ value: unquote(equal[1]) }]
  if (equal?.[2]) return [{ value: true }]
  if (equal?.[3] && isColumn(equal[3], table)) return [{ column: equal[3] }]
  if (/^[\s)]*@bool/.test(after)) return [{ value: true }]
  const reversed = new RegExp(String.raw`(?:${LITERAL}|(?:\w+\.)?"?(\w+)"?)[\s)]*=[\s(]*(?:select\s+)?[\s(]*auth\.jwt\(\)(?:\s+as\s+\w+)?[\s)]*(?:->\s*)?$`, 'i').exec(before)
  if (reversed?.[1] !== undefined) return [{ value: unquote(reversed[1]) }]
  if (reversed?.[2] && isColumn(reversed[2], table)) return [{ column: reversed[2] }]
  return []
}

const unquote = (text: string) => text.replaceAll("''", "'")
const isColumn = (name: string, table: TableInfo) => table.columns.some((column) => column.name === name)

const literalsIn = (text: string): Claims[string][] =>
  [...text.matchAll(new RegExp(String.raw`(?:=|\barray\s*\[|,|\bin\s*\()\s*${LITERAL}`, 'gi'))].map((match) => ({ value: unquote(match[1]!) }))
