import { type Token, tokenize } from './split'

/** 첫 단어가 이것이면 그 자체로는 데이터베이스를 바꾸지 않는다. 안에서 부르는 함수는 따로 확인한다. */
const HARMLESS = new Set(['declare', 'end', 'if', 'elsif', 'elseif', 'while', 'for', 'foreach', 'exit', 'continue', 'return', 'raise',
  'null', 'exception', 'when', 'get', 'open', 'fetch', 'close', 'assert', 'set'])
const SCHEMA = new Set(['create', 'alter', 'drop', 'grant', 'revoke', 'comment'])
const DATA = new Set(['insert', 'update', 'delete', 'truncate', 'with', 'select', 'perform'])
/** 괄호가 뒤따라도 함수 호출이 아닌 단어 */
const SYNTAX = new Set(['and', 'or', 'not', 'in', 'exists', 'any', 'all', 'some', 'values', 'as', 'on', 'select', 'where', 'from', 'by',
  'if', 'elsif', 'elseif', 'when', 'then', 'else', 'case', 'over', 'filter', 'using', 'limit', 'offset', 'having', 'union', 'except',
  'intersect', 'return', 'returning', 'conflict', 'array', 'row', 'rows', 'coalesce', 'nullif', 'greatest', 'least', 'cast', 'extract', 'is',
  'like', 'ilike', 'between', 'set', 'default', 'join', 'lateral', 'distinct', 'while', 'materialized', 'in', 'check', 'key', 'unique',
  'decimal', 'character', 'varying', 'dec', 'time', 'timestamp', 'interval', 'float', 'collate', 'grouping', 'sets', 'rollup', 'cube'])

const significant = (tokens: Token[]) => tokens.filter((token) => token.kind !== 'space' && token.kind !== 'comment')
const isWord = (token: Token | undefined, ...words: string[]) => token?.kind === 'word' && words.includes(token.text.toLowerCase())
const isMark = (token: Token | undefined, mark: string) => token?.kind === 'mark' && token.text === mark
const nameOf = (token: Token) => (token.kind === 'name' ? token.text.slice(1, -1).replaceAll('""', '"') : token.text.toLowerCase())

export const stripComments = (sql: string): string =>
  tokenize(sql).map((token) => (token.kind === 'comment' ? ' ' : token.text)).join('').trim()

/** 문장이 부르는 함수 이름. 'schema.name' 또는 'name' */
export function calledFunctions(sql: string): string[] {
  const tokens = significant(tokenize(sql))
  const names: string[] = []
  tokens.forEach((token, i) => {
    if (!isMark(tokens[i + 1], '(') || (token.kind !== 'word' && token.kind !== 'name')) return
    if (token.kind === 'word' && SYNTAX.has(token.text.toLowerCase())) return
    let first = i
    while (isMark(tokens[first - 1], '.') && first >= 2) first -= 2
    if (isWord(tokens[first - 1], 'into')) return // insert into t (컬럼)
    if (isWord(tokens[0], 'with') && isCteName(tokens, i + 1)) return
    names.push(tokens.slice(first, i + 1).filter((t) => !isMark(t, '.')).map(nameOf).slice(-2).join('.'))
  })
  return names
}

/** with 이름(컬럼) as (select ...) */
function isCteName(tokens: Token[], open: number): boolean {
  let depth = 0
  let i = open
  for (; i < tokens.length; i++) {
    if (isMark(tokens[i], '(')) depth++
    else if (isMark(tokens[i], ')') && --depth === 0) break
  }
  if (!isWord(tokens[++i], 'as')) return false
  while (isWord(tokens[i + 1], 'not', 'materialized')) i++
  return isMark(tokens[i + 1], '(') && isWord(tokens[i + 2], 'select', 'insert', 'update', 'delete', 'with', 'values')
}

export type Step = { kind: 'schema' | 'data'; sql: string } | { kind: 'harmless' }

/**
 * DO 블록을 단계로 나눈다. 무엇을 하는지 확실하지 않은 단계가 하나라도 있으면 undefined를 돌려준다.
 * isKnown은 함수가 권한이나 구조를 바꾸지 않는다고 확인됐는지 답한다.
 */
export function blockSteps(block: string, isKnown: (name: string) => boolean): Step[] | undefined {
  const body = bodyOf(block)
  if (!body) return undefined
  const steps: Step[] = []
  let declaring = false
  for (const tokens of splitSteps(body.tokens)) {
    const words = significant(tokens)
    const first = words[0]
    if (!first) continue
    const word = first.kind === 'word' ? first.text.toLowerCase() : ''
    const sql = tokens.map((token) => (token.kind === 'comment' ? ' ' : token.text)).join('').trim()

    if (word === 'execute' && words.length === 2 && words[1]!.kind === 'string') {
      const inner = literalValue(words[1]!.text)
      if (inner === undefined) return undefined
      steps.push({ kind: 'schema', sql: inner })
      continue
    }
    if (SCHEMA.has(word)) {
      const runsQuery = word === 'create' && /^create\b[^(]*\b(table|materialized)\b/i.test(sql)
      if (runsQuery && !calledFunctions(sql.replace(/^[^(]*?\btable\b\s+(if\s+not\s+exists\s+)?[^\s(]+\s*(?=\()/i, '')).every(isKnown)) return undefined
      steps.push({ kind: 'schema', sql })
      continue
    }
    if (word === 'declare') declaring = true
    else if (isWord(first, 'begin')) declaring = false
    const assigns = isMark(words[1], ':') || isMark(words[1], '=') || isMark(words[1], '.') || isMark(words[1], '[')
    if (!HARMLESS.has(word) && !DATA.has(word) && !assigns && !(declaring && body.declares)) return undefined
    if (words.some((token) => isWord(token, 'execute')) || !calledFunctions(sql).every(isKnown)) return undefined
    steps.push(DATA.has(word) ? { kind: 'data', sql } : { kind: 'harmless' })
  }
  return steps
}

/** 문장이 시작될 수 있는 곳에서 나눈다. CASE 식 안의 then, else에서는 나누지 않는다. */
function splitSteps(tokens: Token[]): Token[][] {
  const steps: Token[][] = [[]]
  let cases = 0
  let previous: Token | undefined
  let sawBegin = false
  for (const token of tokens) {
    if (isWord(token, 'case') && !isWord(previous, 'end')) cases++
    const closesCase = cases > 0 && isWord(token, 'end')
    if (closesCase) cases--
    if (isMark(token, ';') || (cases === 0 && !closesCase && isWord(token, 'begin', 'then', 'else', 'loop'))) {
      // 선언부가 끝났음을 알리는 begin은 단계로 남긴다.
      if (isWord(token, 'begin') && !sawBegin) {
        sawBegin = true
        steps.push([{ kind: 'word', text: 'null' }])
      }
      steps.push([])
    } else steps.at(-1)!.push(token)
    if (token.kind !== 'space' && token.kind !== 'comment') previous = token
  }
  return steps
}

function bodyOf(block: string): { tokens: Token[]; index: number; all: Token[]; tag: string; declares: boolean } | undefined {
  const all = tokenize(block)
  const index = all.findIndex((token) => token.kind === 'string' && token.text.startsWith('$'))
  if (index < 0) return undefined
  const text = all[index]!.text
  const tag = text.slice(0, text.indexOf('$', 1) + 1)
  const tokens = tokenize(text.slice(tag.length, -tag.length))
  return { tokens, index, all, tag, declares: isWord(significant(tokens)[0], 'declare') }
}

function literalValue(text: string): string | undefined {
  if (text.startsWith("'")) return text.slice(1, -1).replaceAll("''", "'")
  if (!text.startsWith('$')) return undefined
  const tag = text.slice(0, text.indexOf('$', 1) + 1)
  return text.slice(tag.length, -tag.length)
}

/** EXCEPTION 처리를 뺀 DO 블록. 처리가 없으면 undefined */
export function withoutHandlers(block: string): string | undefined {
  const body = bodyOf(block)
  if (!body) return undefined
  const kept: Token[] = []
  let depth = -1 // 0 이상이면 처리 구간 안
  let previous: Token | undefined
  let found = false
  for (const token of body.tokens) {
    const starts = previous === undefined || isMark(previous, ';') || isWord(previous, 'begin', 'then', 'else', 'loop')
    const afterEnd = isWord(previous, 'end')
    if (token.kind !== 'space' && token.kind !== 'comment') previous = token
    if (depth < 0) {
      if (starts && isWord(token, 'exception')) {
        depth = 0
        found = true
      } else kept.push(token)
    } else if (isWord(token, 'end')) {
      if (depth === 0) {
        depth = -1
        kept.push(token)
      } else depth--
    } else if (!afterEnd && (isWord(token, 'begin', 'loop', 'case') || (starts && isWord(token, 'if')))) depth++
  }
  if (!found) return undefined
  const text = `${body.tag}${kept.map((token) => token.text).join('')}${body.tag}`
  return body.all.map((token, i) => (i === body.index ? text : token.text)).join('')
}
