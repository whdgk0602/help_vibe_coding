export interface Statement {
  sql: string
  /** 주석을 뺀 첫 토큰의 줄 번호 (1부터) */
  line: number
}

const WORD = /[\p{L}\p{N}_$]/u

/** SQL을 문장 단위로 나눈다. 문법은 검사하지 않고 문장 경계만 찾는다. */
export function splitSql(source: string): Statement[] {
  const statements: Statement[] = []
  let start = -1
  let startLine = 0
  let line = 1
  let i = 0
  let previousWord = ''
  let atomicDepth = 0

  const advance = (to: number) => {
    for (; i < to && i < source.length; i++) if (source[i] === '\n') line++
  }
  const endOf = (index: number, length: number) => (index < 0 ? source.length : index + length)
  const begin = () => {
    if (start < 0) {
      start = i
      startLine = line
    }
  }
  const finish = () => {
    if (start >= 0) statements.push({ sql: source.slice(start, i).trim(), line: startLine })
    start = -1
    previousWord = ''
    atomicDepth = 0
  }

  while (i < source.length) {
    const c = source[i]!
    if (/\s/.test(c)) advance(i + 1)
    else if (source.startsWith('--', i)) advance(endOf(source.indexOf('\n', i), 0))
    else if (source.startsWith('/*', i)) advance(blockCommentEnd(source, i))
    else if (c === '\\' && start < 0) advance(endOf(source.indexOf('\n', i), 0)) // psql 명령
    else if (c === "'") {
      begin()
      advance(quotedEnd(source, i, previousWord === 'e' && /e/i.test(source[i - 1] ?? '')))
      previousWord = ''
    } else if (c === '"') {
      begin()
      advance(quotedEnd(source, i, false))
      previousWord = ''
    } else if (c === '$') {
      begin()
      const tag = /^\$(?:[\p{L}_][\p{L}\p{N}_]*)?\$/u.exec(source.slice(i, i + 80))?.[0]
      advance(tag ? endOf(source.indexOf(tag, i + tag.length), tag.length) : i + 1)
      previousWord = ''
    } else if (WORD.test(c)) {
      begin()
      let end = i
      while (end < source.length && WORD.test(source[end]!)) end++
      const word = source.slice(i, end).toLowerCase()
      if (atomicDepth > 0) {
        if (word === 'case') atomicDepth++
        else if (word === 'end') atomicDepth--
      } else if (word === 'atomic' && previousWord === 'begin') atomicDepth = 1
      previousWord = word
      advance(end)
    } else if (c === ';' && atomicDepth === 0) {
      const isCopy = start >= 0 && /^copy\b[\s\S]*\bfrom\s+stdin\b/i.test(source.slice(start, i))
      finish()
      advance(i + 1)
      if (isCopy) {
        const rest = /^\\\.[ \t\r]*$/m.exec(source.slice(i))
        advance(rest ? i + rest.index + rest[0].length : source.length)
      }
    } else {
      begin()
      previousWord = ''
      advance(i + 1)
    }
  }
  finish()
  return statements
}

export interface Token {
  kind: 'word' | 'name' | 'string' | 'comment' | 'space' | 'mark'
  text: string
}

/** 따옴표, 달러 문자열, 주석을 통째로 묶어 나눈다. */
export function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  const push = (kind: Token['kind'], end: number) => {
    tokens.push({ kind, text: source.slice(i, end) })
    i = end
  }
  while (i < source.length) {
    const c = source[i]!
    if (/\s/.test(c)) {
      let end = i + 1
      while (end < source.length && /\s/.test(source[end]!)) end++
      push('space', end)
    } else if (source.startsWith('--', i)) {
      const end = source.indexOf('\n', i)
      push('comment', end < 0 ? source.length : end)
    } else if (source.startsWith('/*', i)) push('comment', blockCommentEnd(source, i))
    else if (c === "'") push('string', quotedEnd(source, i, false))
    else if (/e/i.test(c) && source[i + 1] === "'") push('string', quotedEnd(source, i + 1, true))
    else if (c === '"') push('name', quotedEnd(source, i, false))
    else if (c === '$') {
      const tag = /^\$(?:[\p{L}_][\p{L}\p{N}_]*)?\$/u.exec(source.slice(i, i + 80))?.[0]
      const close = tag ? source.indexOf(tag, i + tag.length) : -1
      if (tag && close >= 0) push('string', close + tag.length)
      else push('mark', i + 1)
    } else if (WORD.test(c)) {
      let end = i
      while (end < source.length && WORD.test(source[end]!)) end++
      push('word', end)
    } else push('mark', i + 1)
  }
  return tokens
}

function blockCommentEnd(source: string, from: number): number {
  let depth = 0
  for (let i = from; i < source.length; i++) {
    if (source.startsWith('/*', i)) {
      depth++
      i++
    } else if (source.startsWith('*/', i)) {
      depth--
      i++
      if (depth === 0) return i + 1
    }
  }
  return source.length
}

function quotedEnd(source: string, from: number, backslashEscapes: boolean): number {
  const quote = source[from]
  for (let i = from + 1; i < source.length; i++) {
    if (backslashEscapes && source[i] === '\\') i++
    else if (source[i] === quote) {
      if (source[i + 1] === quote) i++
      else return i + 1
    }
  }
  return source.length
}
