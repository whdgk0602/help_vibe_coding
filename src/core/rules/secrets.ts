import type { SourceFile } from '../archive/read'
import { children, lineAt, type Module, type Node, walk } from '../project/modules'
import type { Finding } from '../rls/types'

/** 비밀 키 모양의 글자와 위치. 정규식 하나로 찾으면 'eyJ'가 반복될 때 지나치게 오래 걸린다. */
function findKeys(text: string): { value: string; index: number }[] {
  const found = [...text.matchAll(/sb_secret_[A-Za-z0-9_-]{20,}/g)].map((match) => ({ value: match[0], index: match.index }))
  if (text.includes('.eyJ'))
    for (const run of text.matchAll(/[A-Za-z0-9_.-]+/g)) {
      const parts = run[0].split('.')
      let offset = run.index
      for (let i = 0; i + 2 < parts.length; i++) {
        const start = parts[i]!.indexOf('eyJ')
        if (start >= 0 && parts[i]!.length > start + 3 && /^eyJ./.test(parts[i + 1]!) && parts[i + 2]) {
          const value = `${parts[i]!.slice(start)}.${parts[i + 1]}.${parts[i + 2]}`
          found.push({ value, index: offset + start })
          offset += parts[i]!.length + parts[i + 1]!.length + 2
          i++
        }
        offset += parts[i]!.length + 1
      }
    }
  return found.sort((a, b) => a.index - b.index)
}

const ROTATE = '코드에서 지우는 것으로 끝나지 않습니다. Supabase에서 키를 새로 만들고 이전 키를 폐기하세요.'
const NOT_BUNDLED = /^(?:getServerSideProps|getStaticProps|getStaticPaths)$/

/** 관리자 권한을 주는 키인지. 예시 값과 공개된 로컬 개발용 키는 아니다. */
function isSecret(value: string): boolean {
  if (value.startsWith('sb_secret_')) {
    const body = value.slice(10)
    return !/your|example|placeholder|change.?me|xxxx/i.test(body) && new Set(body).size > 6
  }
  const payload = readPayload(value)
  return payload?.role === 'service_role' && payload.iss !== 'supabase-demo'
}

function readPayload(token: string): { role?: unknown; iss?: unknown } | undefined {
  // 역할이 적힌 내용은 이보다 짧을 수 없다. 키 모양이 수만 번 반복되는 파일에서 시간을 아낀다.
  const payload = token.split('.')[1] ?? ''
  if (payload.length < 20) return undefined
  try {
    const value: unknown = JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/')))
    return typeof value === 'object' && value !== null ? value : undefined
  } catch {
    return undefined
  }
}

/** 비밀 키를 가린다. 판정에서 뺀 예시 값도 모양이 같으면 가린다. */
export function maskSecrets(text: string): string {
  let masked = ''
  let at = 0
  for (const { value, index } of findKeys(text)) {
    if (index < at || !(value.startsWith('sb_secret_') || readPayload(value)?.role === 'service_role')) continue
    masked += text.slice(at, index) + (value.startsWith('sb_secret_') ? 'sb_secret_…' : 'eyJ…(service_role)')
    at = index + value.length
  }
  return masked + text.slice(at)
}

const findSecrets = (text: string) => findKeys(text).filter(({ value }) => isSecret(value)).map(({ index }) => index)

export const hasSecret = (text: string) => findSecrets(text).length > 0

/** 파일의 한 줄을 근거로 보여줄 수 있게 가리고 줄인다. */
export function excerptAt(content: string, line: number): string {
  const text = maskSecrets(content.split('\n')[line - 1] ?? '').trim()
  return text.length > 300 ? `${text.slice(0, 300)}…` : text
}

export function checkSecrets(files: SourceFile[], modules: Map<string, Module>): Finding[] {
  const findings = new Map<string, Finding>()
  const add = (rule: 'exposed' | 'public-name' | 'hardcoded', file: SourceFile, offset: number, detail: Omit<Finding, 'id' | 'ruleId' | 'location' | 'evidence'>) => {
    const line = lineAt(file.content, offset)
    const id = `secrets/${rule}:${file.path}:${line}`
    // 같은 줄은 더 심한 쪽 하나만 남긴다. 심한 규칙을 먼저 확인한다.
    if ([...findings.values()].some((f) => f.location?.file === file.path && f.location.line === line)) return
    findings.set(id, { id, ruleId: `secrets/${rule}`, location: { file: file.path, line }, evidence: [{ kind: 'code', excerpt: excerptAt(file.content, line) }], ...detail })
  }
  const exposed = (how: string): Parameters<typeof add>[3] => ({
    status: 'confirmed', severity: 'high', title: '관리자 키가 브라우저에 노출됩니다',
    impact: `누구나 이 키를 꺼내 모든 회원의 데이터를 읽고 바꿀 수 있습니다. ${how}`,
    fix: { guidance: `${ROTATE} 새 키는 NEXT_PUBLIC_이 붙지 않은 환경 변수에 넣고 서버 코드에서만 쓰세요.` },
  })

  const routes = browserRoutes(modules)
  for (const [path, route] of routes) {
    const module = modules.get(path)!
    for (const offset of bundledSecrets(module))
      add('exposed', module, offset, exposed(route.length > 1 ? `브라우저까지 이어지는 경로: ${route.join(' → ')}` : '이 파일은 브라우저로 내려갑니다.'))
  }

  for (const file of files) {
    if (!isServedAsIs(file.path, files)) continue
    for (const offset of findSecrets(file.content)) add('exposed', file, offset, exposed('public 폴더의 파일은 누구나 그대로 받을 수 있습니다.'))
  }

  const publicValues = new Set<string>()
  for (const file of files) {
    for (const match of file.content.matchAll(/(NEXT_PUBLIC_\w+)["']?[ \t]*[:=][ \t]*(["'`]?)([^\s"'`]+)/g)) {
      const start = file.content.lastIndexOf('\n', match.index) + 1
      if (/^\s*(#|\/\/|\*)/.test(file.content.slice(start, match.index + 1))) continue
      const [first] = findSecrets(match[3]!)
      if (first !== undefined) add('exposed', file, match.index, exposed(`${match[1]}처럼 NEXT_PUBLIC_으로 시작하는 변수의 값은 브라우저로 내려갑니다.`))
      // 공개해도 되는 키인지 알 수 없는 값은 아래에서 확인 필요로 알린다.
      if (first !== undefined || /^sb_publishable_/.test(match[3]!) || readPayload(match[3]!)?.role === 'anon') publicValues.add(match[1]!)
    }
  }

  for (const path of routes.keys()) {
    const module = modules.get(path)!
    walkBundled(module, (node) => {
      const name = node.type === 'Identifier' ? (node.name as string) : ''
      if (!/^NEXT_PUBLIC_\w*(SERVICE_ROLE|SECRET)/.test(name) || publicValues.has(name)) return
      add('public-name', module, node.start, {
        status: 'needs_review', severity: 'high', title: '비밀 키로 보이는 변수를 브라우저에서 씁니다',
        impact: `${name}에 실제 비밀 키를 넣었다면 누구나 그 값을 볼 수 있습니다. 값이 비밀 키인지는 확인하지 못했습니다.`,
        fix: { guidance: `이름에서 NEXT_PUBLIC_을 빼고 서버 코드에서만 쓰세요. 이미 배포했다면 ${ROTATE}` },
      })
    })
  }

  for (const file of files) {
    // .env에 넣은 서버용 키는 제자리에 있는 것이다. 예시 파일은 저장소에 함께 올라가므로 확인한다.
    if (/(^|\/)\.env[^/]*$/.test(file.path) && !/example|sample|template/i.test(file.path.split('/').pop()!)) continue
    for (const offset of findSecrets(file.content))
      add('hardcoded', file, offset, {
        status: 'needs_review', severity: 'medium', title: '비밀 키가 파일에 직접 적혀 있습니다',
        impact: '저장소를 볼 수 있는 사람은 이 키로 모든 회원의 데이터를 읽고 바꿀 수 있습니다.',
        fix: { guidance: `키를 환경 변수로 옮기세요. 저장소에 올린 적이 있다면 ${ROTATE}` },
      })
  }

  if (findings.size === 0 && modules.size > 0)
    return [{
      id: 'secrets/exposed', ruleId: 'secrets/exposed', status: 'passed', title: '비밀 키 노출',
      impact: `읽은 코드 파일 ${modules.size}개에서 노출된 Supabase 비밀 키를 찾지 못했습니다.`, evidence: [],
    }]
  return [...findings.values()]
}

/** 앱의 public 폴더. 앱은 package.json이 있는 폴더다. */
function isServedAsIs(path: string, files: SourceFile[]): boolean {
  const app = /^((?:[^/]+\/)*?)public\/.*\.(?:[cm]?js|json)$/i.exec(path)?.[1]
  if (app === undefined) return false
  const manifests = files.filter((file) => /(^|\/)package\.json$/.test(file.path))
  return manifests.length > 0 ? manifests.some((file) => file.path === `${app}package.json`) : !/(^|\/)(?:app|src|lib|server|pages)\//.test(app)
}

/** 앱 폴더나 src 바로 아래의 pages */
const isPage = (path: string) => /^(?:(?!(?:app|src|lib|components|features)\/)[^/]+\/)*(?:src\/)?pages\/(?!api\/)/.test(path)

/** 브라우저에 포함될 수 있는 파일 → 거기까지 이어지는 import 경로 */
function browserRoutes(modules: Map<string, Module>): Map<string, string[]> {
  const routes = new Map<string, string[]>()
  const requested = new Map<string, Set<string>>()
  const queue: { path: string; names: string[]; route: string[] }[] = []
  for (const module of modules.values())
    if (module.directive === 'use client' || isPage(module.path) || /(^|\/)instrumentation-client\.[jt]sx?$/.test(module.path))
      queue.push({ path: module.path, names: ['*'], route: [module.path] })

  while (queue.length > 0) {
    const { path, names, route } = queue.shift()!
    const module = modules.get(path)
    if (!module || module.directive === 'use server' || module.imports.some((i) => i.source === 'server-only')) continue
    const seen = requested.get(path) ?? new Set<string>()
    const fresh = names.filter((name) => !seen.has(name))
    if (fresh.length === 0 && requested.has(path)) continue
    for (const name of fresh) seen.add(name)
    requested.set(path, seen)
    if (!routes.has(path)) routes.set(path, route)

    const bundled = isPage(path) ? bundledNames(module) : undefined
    for (const ref of module.imports) {
      if (!ref.resolved || !modules.has(ref.resolved)) continue
      let next = ref.names
      if (ref.reexports) {
        // 번들러는 쓰지 않는 다시 내보내기를 뺀다.
        const all = seen.has('*')
        next = ref.reexports.get('*') === '*'
          ? (all ? ['*'] : [...seen].filter((name) => provides(modules, ref.resolved!, name)))
          : [...ref.reexports].filter(([outer]) => all || seen.has(outer)).map(([, inner]) => inner)
        if (next.length === 0) continue
      } else if (bundled) {
        const locals = [...module.imported].filter(([, from]) => from.ref === ref).map(([local]) => local)
        if (locals.length > 0 && !locals.some((local) => bundled.has(local))) continue
      }
      queue.push({ path: ref.resolved, names: next, route: [...route, ref.resolved] })
    }
  }
  return routes
}

/** 이 파일이나, 이 파일이 다시 내보내는 파일이 그 이름을 내보내는지 */
function provides(modules: Map<string, Module>, path: string, name: string, seen = new Set<string>()): boolean {
  const module = modules.get(path)
  if (!module || seen.has(path)) return false
  seen.add(path)
  let found = false
  for (const statement of module.ast.body as Node[]) {
    if (statement.type === 'ExportDefaultDeclaration') found ||= name === 'default'
    if (statement.type !== 'ExportNamedDeclaration') continue
    for (const s of statement.specifiers as Node[]) found ||= (s.exported.name ?? s.exported.value) === name
    if (statement.declaration) walk(statement.declaration, (node) => {
      if (/^(Function|Class)Declaration$/.test(node.type)) {
        found ||= node.id?.name === name
        return false
      }
      if (node.type === 'VariableDeclarator') {
        walk(node.id, (id) => { found ||= id.type === 'Identifier' && id.name === name })
        return false
      }
      return undefined
    })
  }
  return found || module.imports.some((ref) => ref.reexports?.get('*') === '*' && ref.resolved !== undefined && provides(modules, ref.resolved, name, seen))
}

/** 브라우저에 남는 구문. pages의 데이터 함수와, 그 함수만 쓰던 선언은 빌드할 때 빠진다. */
function bundledStatements(module: Module): Node[] {
  const all = children(module.ast)
  if (!isPage(module.path)) return all
  const namesOf = (declaration: Node | undefined): string[] => (declaration?.declarations as Node[] | undefined)?.map((d) => (d.id.name as string | undefined) ?? '') ?? [declaration?.id?.name ?? '']
  const uses = new Map(all.map((statement) => {
    const names = new Set<string>()
    walk(statement, (node) => { if (node.type === 'Identifier' || node.type === 'JSXIdentifier') names.add(node.name) })
    return [statement, names]
  }))
  const removed = new Set(all.filter((s) => s.type === 'ExportNamedDeclaration' && NOT_BUNDLED.test(namesOf(s.declaration)[0]!)))
  for (let before = -1; before !== removed.size;) {
    before = removed.size
    for (const statement of all) {
      if (removed.has(statement) || !/^(Variable|Function|Class)Declaration$/.test(statement.type)) continue
      const names = namesOf(statement)
      const usedBy = (list: Iterable<Node>) => [...list].some((other) => other !== statement && names.some((name) => uses.get(other)!.has(name)))
      if (names.every(Boolean) && usedBy(removed) && !usedBy(all.filter((s) => !removed.has(s)))) removed.add(statement)
    }
  }
  return all.filter((statement) => !removed.has(statement))
}

/** 브라우저에 남는 코드만 본다. */
function walkBundled(module: Module, visit: (node: Node) => void) {
  for (const statement of bundledStatements(module)) {
    walk(statement, (node) => {
      if (node.type === 'ImportDeclaration') return false
      visit(node)
      return undefined
    })
  }
}

function bundledNames(module: Module): Set<string> {
  const names = new Set<string>()
  walkBundled(module, (node) => {
    if (node.type === 'Identifier' || node.type === 'JSXIdentifier') names.add(node.name)
  })
  return names
}

/** 실행 코드의 문자열에 든 비밀 키의 위치. 주석은 빌드할 때 빠지므로 제외한다. */
function bundledSecrets(module: Module): number[] {
  const offsets: number[] = []
  walkBundled(module, (node) => {
    if (/^(StringLiteral|TemplateElement|JSXText)$/.test(node.type))
      for (const offset of findSecrets(module.content.slice(node.start, node.end))) offsets.push(node.start + offset)
  })
  return offsets
}
