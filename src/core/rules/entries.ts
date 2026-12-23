import { lineAt, type Module, type Node, walk } from '../project/modules'
import type { Finding } from '../rls/types'
import { excerptAt } from './secrets'
import { type Binding, isFunction, type TraceEvent, Tracer } from './trace'

const RULE = 'entry/no-auth'
const METHODS = /^(GET|POST|PUT|PATCH|DELETE)$/
const ROUTE = /(^|\/)app\/(?:.*\/)?route\.[jt]sx?$/
const API = /(^|\/)pages\/api\/.+\.[jt]sx?$/
const PROXY = /^((?:.*\/)?)(?:src\/)?(?:proxy|middleware)\.[jt]s$/

interface Entry extends Binding {
  name: string
  /** 진입점이 있는 파일. 구현은 다른 파일일 수 있다. */
  file: Module
}

/** 외부에서 부를 수 있는 서버 코드가 로그인 확인 없이 데이터를 바꾸는지 본다. 실행하지 않으므로 확인 필요까지만 판정한다. */
export function checkEntries(modules: Map<string, Module>, unparsed: string[]): Finding[] {
  const tracer = new Tracer(modules, new Set(unparsed))
  const entries = [...modules.values()].flatMap((module) => findEntries(module, tracer))
  const proxies = [...modules.values()].flatMap((module) => {
    const app = PROXY.exec(module.path)?.[1]
    if (app === undefined) return []
    const checks = ['proxy', 'middleware', 'default'].some((name) => {
      const found = tracer.exported(module.path, name)
      return found && found !== 'unknown' && tracer.trace(found).events.some((e) => e.kind === 'auth')
    })
    // matcher에서 api를 빼는 경우가 많다.
    return checks ? [{ app, skipsApi: /\(\?![^)]*\bapi\b/.test(module.content) }] : []
  })

  const findings: Finding[] = []
  for (const entry of entries) {
    const finding = judgeEntry(entry, tracer, (path) => proxies.some(({ app, skipsApi }) =>
      path.startsWith(app) && !(skipsApi && /\/api\//.test(path))))
    if (finding) findings.push(finding)
  }
  if (findings.length === 0 && entries.length > 0)
    findings.push({
      id: RULE, ruleId: RULE, status: 'passed', title: '로그인 확인이 없는 서버 코드',
      impact: `서버 진입점 ${entries.length}개에서 로그인 확인 없이 Supabase 데이터를 바꾸는 코드를 찾지 못했습니다.`, evidence: [],
    })
  return findings
}

function findEntries(module: Module, tracer: Tracer): Entry[] {
  const names = ROUTE.test(module.path) ? tracer.exportNames(module).filter((name) => METHODS.test(name))
    : API.test(module.path) ? ['default']
    : module.directive === 'use server' ? tracer.exportNames(module) : []
  const entries: Entry[] = []
  for (const name of names) {
    const found = tracer.exported(module.path, name)
    // 읽지 못한 파일이 구현이면 그 구현을 알 수 없다. 이 파일의 구문을 대신 본다.
    const binding = found === 'unknown' ? { module, node: module.ast } : found
    if (binding && !entries.some((e) => e.node === binding.node)) entries.push({ ...binding, name, file: module })
  }
  const parents: Node[] = []
  walk(module.ast, (node) => {
    if (isFunction(node) && (node.body.directives as Node[] | undefined)?.some((d) => d.value.value === 'use server')) {
      const line = lineAt(module.content, node.start)
      const owner = parents.find((p) => p.type === 'VariableDeclarator' && p.init === node)
      entries.push({ module, node, file: module, name: node.id?.name ?? owner?.id.name ?? `${line}번째 줄` })
    }
    if (node.type === 'VariableDeclarator') parents.push(node)
  })
  return entries
}

function judgeEntry(entry: Entry, tracer: Tracer, hasProxyCheck: (path: string) => boolean): Finding | undefined {
  const { file, name } = entry
  const { events, admin } = tracer.trace(entry)
  const isRisky = ({ kind }: TraceEvent) => kind === 'write' || (admin && kind === 'read')
  let risk = events.findIndex((e) => isRisky(e) || e.kind === 'unknown')
  // 관리자 클라이언트를 만들어 다른 곳에 넘기면 무엇을 하는지 끝까지 따라가지 못할 수 있다.
  if (risk < 0 && admin && !events.some((e) => e.kind === 'auth')) risk = events.findIndex((e) => e.kind === 'client')
  const event = events[risk]
  if (!event || events.slice(0, risk).some((e) => e.kind === 'auth')) return undefined

  // 여러 줄에 걸친 호출은 메서드 이름이 있는 줄을 가리킨다.
  const riskLine = lineAt(event.module.content, event.node.callee?.property?.start ?? event.node.start)
  const base = {
    id: `${RULE}:${file.path}#${name}`, ruleId: RULE,
    location: { file: file.path, line: entry.module === file && entry.node !== file.ast ? lineAt(file.content, entry.node.start) : 1 },
    evidence: [{ kind: 'code' as const, excerpt: excerptAt(event.module.content, riskLine) }],
  }
  if (event.kind === 'unknown')
    return { ...base, status: 'inconclusive', title: `${name}의 로그인 확인 여부를 알 수 없습니다`, impact: '이어지는 코드 파일을 읽지 못해 끝까지 확인하지 못했습니다.' }

  const sessionOnly = events.slice(0, risk).some((e) => e.kind === 'session')
  const inProxy = hasProxyCheck(file.path)
  const where = event.module === file ? '' : ` 해당 코드는 ${event.module.path}:${riskLine}에 있습니다.`
  return {
    ...base, status: 'needs_review', severity: inProxy ? 'low' : 'medium',
    title: sessionOnly ? `${name}이(가) 믿을 수 없는 방법으로 로그인을 확인합니다` : `${name}에서 로그인 확인을 찾지 못했습니다`,
    impact: `${sessionOnly ? 'getSession()은 쿠키의 내용을 그대로 돌려주므로 서버에서는 믿을 수 없습니다. ' : '로그인하지 않은 사람도 이 코드를 부를 수 있습니다. '}`
      + `${admin ? '관리자 키를 쓰는 코드입니다. 관리자 접속은 RLS를 우회하므로 이 확인이 유일한 방어입니다.' : '일반 권한으로 접속하는 코드라면 RLS가 올바르면 막힐 수 있습니다.'}${where}`,
    fix: {
      guidance: `데이터를 다루기 전에 supabase.auth.getClaims()나 getUser()로 로그인한 회원인지 확인하고, 아니면 바로 끝내세요. 웹훅이라면 서명을 확인하세요.${
        inProxy ? ' proxy에서 확인하고 있지만, 빠지는 경로가 생길 수 있으니 진입점 안에서도 확인하세요.' : ''} 누구나 써도 되는 기능이라면 그대로 두어도 됩니다.`,
    },
  }
}
