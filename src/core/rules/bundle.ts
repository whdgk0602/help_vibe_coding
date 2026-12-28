import type { SourceFile } from '../archive/read'
import { folderOf, parseObject } from '../project/detect'
import { children, type ImportRef, type Module, nameOf, type Node, walk } from '../project/modules'

export interface BrowserFile {
  /** 브라우저 코드에서 이 파일까지 이어지는 import 경로 */
  route: string[]
  /** 빌드한 뒤에도 남는 구문과 선언 */
  kept: Node[]
}

const NOT_BUNDLED = /^(?:getServerSideProps|getStaticProps|getStaticPaths)$/

/** 앱 폴더나 src 바로 아래의 pages */
export const isPage = (path: string) => /^(?:(?!(?:app|src|lib|components|features)\/)[^/]+\/)*(?:src\/)?pages\/(?!api\/)/.test(path)

/** 브라우저 코드가 시작되는 파일 */
const isEntry = (module: Module) => module.directive === 'use client' || isPage(module.path) || /(^|\/)instrumentation-client\.[jt]sx?$/.test(module.path)

/** 브라우저에 포함될 수 있는 파일. from을 주면 그 조건에 맞는 파일에서 시작하는 것만 본다. */
export function browserFiles(modules: Map<string, Module>, files: SourceFile[], from: (path: string) => boolean = () => true): Map<string, BrowserFile> {
  const found = new Map<string, BrowserFile>()
  const requested = new Map<string, Set<string>>()
  const runsOnImport = sideEffectsOf(files)
  const queue: { path: string; names: string[]; route: string[] }[] = []
  for (const module of modules.values()) if (isEntry(module) && from(module.path)) queue.push({ path: module.path, names: ['*'], route: [module.path] })

  for (let at = 0; at < queue.length; at++) {
    const { path, names, route } = queue[at]!
    const module = modules.get(path)
    if (!module || module.directive === 'use server' || module.imports.some((i) => i.source === 'server-only')) continue
    const seen = requested.get(path) ?? new Set<string>()
    if (requested.has(path) && names.every((name) => seen.has(name))) continue
    for (const name of names) seen.add(name)
    requested.set(path, seen)

    const parts = isEntry(module) ? undefined : keptParts(module, seen)
    const kept = parts?.map(({ node }) => node) ?? browserStatements(module)
    if (found.has(path)) found.get(path)!.kept = kept
    else found.set(path, { route, kept })
    if (module.imports.length === 0) continue
    const uses = parts ? merge(parts.map((part) => part.uses)) : references(kept)
    for (const [outer, local] of partsOf(module).aliases) if (seen.has('*') || seen.has(outer)) uses.set(local, '*')
    const loaded = module.imports.some((ref) => ref.dynamic) ? dynamicSources(kept) : new Set<string>()

    for (const ref of module.imports) {
      if (!ref.resolved || !modules.has(ref.resolved)) continue
      const next = ref.reexports ? reexported(modules, ref, seen) : ref.dynamic ? (loaded.has(ref.source) ? ['*'] : undefined) : imported(module, ref, uses)
      // 쓰는 이름이 없어도 불러온 파일의 실행되는 구문은 남는다.
      if (!next || (next.length === 0 && !runsOnImport(ref.resolved))) continue
      queue.push({ path: ref.resolved, names: next, route: [...route, ref.resolved] })
    }
  }
  return found
}

/** 이 파일을 거쳐 쓰는 이름 */
function reexported(modules: Map<string, Module>, ref: ImportRef, seen: Set<string>): string[] {
  const all = seen.has('*')
  return ref.reexports!.get('*') === '*'
    ? (all ? ['*'] : [...seen].filter((name) => provides(modules, ref.resolved!, name)))
    : [...ref.reexports!].filter(([outer]) => all || seen.has(outer)).map(([, inner]) => inner)
}

/** 남는 구문이 쓰는 이름. 파일을 아예 불러오지 않으면 undefined */
function imported(module: Module, ref: ImportRef, uses: Uses): string[] | undefined {
  const locals = [...module.imported].filter(([, from]) => from.ref === ref)
  const names = new Set<string>()
  for (const [local, { name }] of locals) {
    const used = uses.get(local)
    if (!used) continue
    if (name === '*' && used !== '*') for (const member of used) names.add(member)
    else names.add(name)
  }
  // 데이터 함수만 쓰는 import는 pages를 빌드할 때 통째로 빠진다.
  return isPage(module.path) && locals.length > 0 && names.size === 0 ? undefined : [...names]
}

/** 이 파일이나, 이 파일이 다시 내보내는 파일이 그 이름을 내보내는지 */
function provides(modules: Map<string, Module>, path: string, name: string, seen = new Set<string>()): boolean {
  const module = modules.get(path)
  if (!module || seen.has(path)) return false
  seen.add(path)
  const { aliases, parts } = partsOf(module)
  return aliases.has(name) || parts.some((part) => part.exports.includes(name))
    || module.imports.some((ref) => ref.reexports?.has(name) || (ref.reexports?.get('*') === '*' && ref.resolved !== undefined && provides(modules, ref.resolved, name, seen)))
}

/** 불러오기만 해도 실행되는지. package.json의 sideEffects에 값이 있으면 빌드 도구가 쓰지 않는 파일을 뺀다. */
function sideEffectsOf(files: SourceFile[]): (path: string) => boolean {
  const packages = new Map(files.filter(({ path }) => /(^|\/)package\.json$/.test(path)).map(({ path, content }) => {
    const value = parseObject(content)?.sideEffects
    return [folderOf(path), value === undefined || value === true]
  }))
  return (path) => {
    for (let folder = folderOf(path); ; folder = folderOf(folder)) {
      const runs = packages.get(folder)
      if (runs !== undefined) return runs
      if (!folder) return true
    }
  }
}

/** 최상위 구문이나 선언 하나 */
interface Part {
  node: Node
  declares: string[]
  exports: string[]
  /** 불러올 때 실행되어, 쓰지 않아도 남는다. */
  runs: boolean
  uses: Uses
}
/** 쓰는 이름 → 그 이름에서 꺼내 쓰는 속성. '*'는 전부 */
type Uses = Map<string, Set<string> | '*'>

const cache = new WeakMap<Module, { parts: Part[]; aliases: Map<string, string> }>()

/** aliases는 export { a as b }처럼 이름만 내보내는 것. 내보내는 이름 → 파일 안의 이름 */
export function partsOf(module: Module) {
  const cached = cache.get(module)
  if (cached) return cached
  const parts: Part[] = []
  const aliases = new Map<string, string>()
  const add = (node: Node, declares: string[], exports: string[]) => parts.push({ node, declares, exports, runs: runsOnLoad(node), uses: references([node]) })
  const declare = (node: Node, exported: boolean) => {
    if (node.type === 'VariableDeclaration') {
      for (const one of node.declarations as Node[]) {
        const names = patternNames(one.id)
        add(one, names, exported ? names : [])
      }
    } else {
      const names = /^(Function|Class)Declaration$|^TSEnumDeclaration$/.test(node.type) && node.id ? [node.id.name as string] : []
      add(node, names, exported ? names : [])
    }
  }
  for (const statement of children(module.ast)) {
    if (statement.type === 'ImportDeclaration' || statement.type === 'ExportAllDeclaration') continue
    if (statement.type === 'ExportNamedDeclaration') {
      if (statement.source) continue
      for (const s of statement.specifiers as Node[]) aliases.set(nameOf(s.exported), nameOf(s.local))
      if (statement.declaration) declare(statement.declaration, true)
    } else if (statement.type === 'ExportDefaultDeclaration') {
      const name = statement.declaration.id?.name as string | undefined
      add(statement.declaration, name && statement.declaration.type.endsWith('Declaration') ? [name] : [], ['default'])
    } else declare(statement, false)
  }
  const result = { parts, aliases }
  cache.set(module, result)
  return result
}

function merge(all: Uses[]): Uses {
  const merged: Uses = new Map()
  for (const uses of all) for (const [name, used] of uses) {
    const known = merged.get(name)
    merged.set(name, used === '*' || known === '*' ? '*' : new Set([...(known ?? []), ...used]))
  }
  return merged
}

/** 이름들을 쓸 때 브라우저에 남는 구문과 선언. '*'는 내보내는 전부 */
function keptParts(module: Module, names: Set<string>): Part[] {
  const { parts, aliases } = partsOf(module)
  const all = names.has('*')
  const kept = new Set<Part>()
  const wanted = [...aliases].filter(([outer]) => all || names.has(outer)).map(([, local]) => local)
  const keep = (part: Part) => {
    if (kept.has(part)) return
    kept.add(part)
    wanted.push(...part.uses.keys())
  }
  for (const part of parts) if (part.runs || part.exports.some((name) => all || names.has(name))) keep(part)
  const declared = new Map<string, Part[]>()
  for (const part of parts) for (const name of part.declares) declared.set(name, [...(declared.get(name) ?? []), part])
  for (let i = 0; i < wanted.length; i++) for (const part of declared.get(wanted[i]!) ?? []) keep(part)
  return parts.filter((part) => kept.has(part))
}

/** 불러올 때 실행되는 코드가 있는지. 함수 안은 부를 때 실행된다. */
function runsOnLoad(root: Node): boolean {
  let runs = false
  walk(root, (node) => {
    if (runs || /Function|^(?:Object|Class|ClassPrivate)Method$/.test(node.type)) return false
    if (/^Class(?:Private)?Property$/.test(node.type) && !node.static) return false
    if (/^(?:Optional)?CallExpression$|^NewExpression$/.test(node.type)) runs = !isPure(node)
    else if (/^(?:Assignment|Update|Await|Import|TaggedTemplate)Expression$|^(?:If|For|ForIn|ForOf|While|DoWhile|Switch|Try|Throw|Block|Labeled)Statement$|^StaticBlock$|^TSExportAssignment$/.test(node.type)) runs = true
    return undefined
  })
  return runs
}

const isPure = (node: Node) => ((node.leadingComments ?? []) as { value: string }[]).some(({ value }) => /[@#]__PURE__/.test(value))

function patternNames(pattern: Node): string[] {
  if (pattern.type === 'Identifier') return [pattern.name]
  if (pattern.type === 'ObjectPattern') return (pattern.properties as Node[]).flatMap((p) => patternNames(p.type === 'RestElement' ? p.argument : p.value))
  if (pattern.type === 'ArrayPattern') return (pattern.elements as (Node | null)[]).flatMap((one) => (one ? patternNames(one) : []))
  if (pattern.type === 'AssignmentPattern') return patternNames(pattern.left)
  return pattern.type === 'RestElement' ? patternNames(pattern.argument) : []
}

/** 구문이 쓰는 이름. 속성 이름은 변수를 쓰는 것이 아니다. */
function references(nodes: Node[]): Uses {
  const uses: Uses = new Map()
  const stack = [...nodes]
  while (stack.length > 0) {
    const node = stack.pop()!
    if (node.type === 'Identifier' || node.type === 'JSXIdentifier') {
      uses.set(node.name, '*')
      continue
    }
    const member = /^(?:Optional)?MemberExpression$/.test(node.type)
    if (member && !node.computed && node.object.type === 'Identifier' && node.property.type === 'Identifier') {
      const known = uses.get(node.object.name)
      if (known !== '*') uses.set(node.object.name, new Set([...(known ?? []), node.property.name]))
      continue
    }
    const label = node.computed ? undefined : member ? node.property : /^(?:Object|Class)(?:Property|Method)$/.test(node.type) ? node.key : undefined
    for (const child of children(node)) if (child !== label) stack.push(child)
  }
  return uses
}

function dynamicSources(nodes: Node[]): Set<string> {
  const sources = new Set<string>()
  for (const root of nodes) walk(root, (node) => {
    const source = node.type === 'ImportExpression' ? node.source : node.type === 'CallExpression' ? node.arguments[0] : undefined
    if (source?.type === 'StringLiteral') sources.add(source.value)
  })
  return sources
}

/** 브라우저 코드의 파일에서 남는 구문. pages의 데이터 함수와, 그 함수만 쓰던 선언은 빌드할 때 빠진다. */
export function browserStatements(module: Module): Node[] {
  const all = children(module.ast).filter((statement) => statement.type !== 'ImportDeclaration')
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
