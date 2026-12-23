import { parse, type ParserPlugin } from '@babel/parser'
import type { SourceFile } from '../archive/read'
import { folderOf, parseObject } from './detect'

/** Babel AST 노드. 종류별 타입 대신 필요한 속성만 확인해서 쓴다. */
export type Node = { type: string; start: number; end: number } & Record<string, any>

export interface ImportRef {
  source: string
  /** 업로드한 파일 중 어느 것인지. 외부 패키지면 없다. */
  resolved?: string
  /** 가져온 이름. '*'는 전부 */
  names: string[]
  /** 다시 내보내기만 하는 구문. 내보내는 이름 → 원래 이름. export *는 '*' → '*' */
  reexports?: Map<string, string>
}

export interface Module {
  path: string
  content: string
  ast: Node
  directive?: 'use client' | 'use server'
  imports: ImportRef[]
  /** 이 파일에서 쓰는 이름 → 가져온 곳 */
  imported: Map<string, { ref: ImportRef; name: string }>
}

const TYPE_ONLY = /^(?:TS|Declare)/
const TYPE_WITH_VALUE = /^TS(?:As|Satisfies|NonNull|Instantiation)Expression$|^TS(?:TypeAssertion|EnumDeclaration|EnumBody|EnumMember|ExportAssignment|ModuleDeclaration|ModuleBlock|ParameterProperty)$/

/** 실행되는 코드에 해당하는 하위 노드를 소스 순서대로 */
export function children(node: Node): Node[] {
  const found: Node[] = []
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc' || key === 'errors' || key === 'extra' || key.endsWith('Comments') || key === 'comments' || key === 'tokens') continue
    for (const item of Array.isArray(value) ? value : [value])
      if (item && typeof item === 'object' && typeof item.type === 'string' && (!TYPE_ONLY.test(item.type) || TYPE_WITH_VALUE.test(item.type))) found.push(item)
  }
  return found.sort((a, b) => a.start - b.start)
}

/** visit이 false를 돌려주면 그 아래는 보지 않는다. */
export function walk(root: Node, visit: (node: Node) => boolean | void) {
  const stack = [root]
  while (stack.length > 0) {
    const node = stack.pop()!
    if (visit(node) !== false) stack.push(...children(node).reverse())
  }
}

export const lineAt = (content: string, offset: number) => content.slice(0, offset).split('\n').length

export function loadModules(files: SourceFile[]): { modules: Map<string, Module>; unparsed: string[] } {
  const resolve = createResolver(files)
  const modules = new Map<string, Module>()
  const unparsed: string[] = []
  for (const { path, content } of files) {
    if (!CODE.test(path) || /\.d\.[cm]?ts$/i.test(path)) continue
    const ast = parseCode(path, content)
    if (!ast) {
      unparsed.push(path)
      continue
    }
    const names = (ast.program.directives as Node[]).map((d) => d.value.value as string)
    const directive = (['use client', 'use server'] as const).find((name) => names.includes(name))
    modules.set(path, { path, content, ast: ast.program, directive, ...readImports(ast.program, (source) => resolve(path, source)) })
  }
  return { modules, unparsed }
}

const CODE = /\.(?:[cm]?[jt]s|[jt]sx)$/i

function parseCode(path: string, content: string): Node | undefined {
  const typescriptOnly = /\.[cm]?ts$/i.test(path)
  const plugins: ParserPlugin[] = typescriptOnly ? ['typescript', 'decorators-legacy'] : ['typescript', 'jsx', 'decorators-legacy']
  try {
    const file = parse(content, { sourceType: 'unambiguous', plugins, allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true, errorRecovery: true })
    // 이름이 겹치는 것은 구조를 읽는 데 지장이 없다. 다른 오류는 잘못 읽었을 수 있다.
    const errors = (file.errors ?? []) as { reasonCode?: string }[]
    return errors.every((e) => e.reasonCode === 'VarRedeclaration' || e.reasonCode === 'DuplicateExport') ? (file as unknown as Node) : undefined
  } catch {
    return undefined
  }
}

function readImports(program: Node, resolve: (source: string) => string | undefined): Pick<Module, 'imports' | 'imported'> {
  const imports: ImportRef[] = []
  const imported: Module['imported'] = new Map()
  const used = new Set<string>()
  const required = new Map<Node, ImportRef>()
  const declarators: Node[] = []
  walk(program, (node) => {
    if (node.type === 'ImportDeclaration') return false
    if (node.type === 'Identifier' || node.type === 'JSXIdentifier') used.add(node.name)
    return undefined
  })
  const add = (source: string, names: string[], reexports?: Map<string, string>) => {
    const ref: ImportRef = { source, resolved: resolve(source), names, ...(reexports && { reexports }) }
    imports.push(ref)
    return ref
  }
  walk(program, (node) => {
    if (node.type === 'ImportDeclaration') {
      if (node.importKind === 'type' || node.importKind === 'typeof') return false
      const specifiers = (node.specifiers as Node[]).filter((s) => s.importKind !== 'type' && used.has(s.local.name))
      if (specifiers.length === 0 && node.specifiers.length > 0) return false
      const names = specifiers.map((s) => (s.type === 'ImportDefaultSpecifier' ? 'default' : s.type === 'ImportNamespaceSpecifier' ? '*' : nameOf(s.imported)))
      const ref = add(node.source.value, names)
      specifiers.forEach((s, i) => imported.set(s.local.name, { ref, name: names[i]! }))
      return false
    }
    if (node.type === 'ExportAllDeclaration' && node.exportKind !== 'type') {
      add(node.source.value, ['*'], new Map([['*', '*']]))
      return false
    }
    if (node.type === 'ExportNamedDeclaration' && node.source && node.exportKind !== 'type') {
      const pairs = (node.specifiers as Node[]).filter((s) => s.exportKind !== 'type')
        .map((s): [string, string] => [nameOf(s.exported), s.type === 'ExportSpecifier' ? nameOf(s.local) : '*'])
      if (pairs.length > 0) add(node.source.value, pairs.map(([, name]) => name), new Map(pairs))
      return false
    }
    const dynamic = node.type === 'ImportExpression' ? node.source
      : node.type === 'CallExpression' && (node.callee.type === 'Import' || (node.callee.type === 'Identifier' && node.callee.name === 'require')) ? node.arguments[0] : undefined
    if (dynamic?.type === 'StringLiteral') {
      required.set(node, add(dynamic.value, ['*']))
    }
    if (node.type === 'VariableDeclarator' && node.init) declarators.push(node)
    return undefined
  })
  for (const { id, init } of declarators) {
    const ref = required.get(init.type === 'AwaitExpression' ? init.argument : init)
    if (!ref) continue
    if (id.type === 'Identifier') imported.set(id.name, { ref, name: '*' })
    else if (id.type === 'ObjectPattern')
      for (const p of id.properties as Node[])
        if (p.type === 'ObjectProperty' && p.value.type === 'Identifier' && !p.computed) imported.set(p.value.name, { ref, name: nameOf(p.key) })
  }
  return { imports, imported }
}

/** 이름이나 문자열로 적힌 이름 */
export const nameOf = (node: Node): string => (node.type === 'StringLiteral' ? node.value : node.name)

const EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.mts', '.cts', '/index.ts', '/index.tsx', '/index.js', '/index.jsx', '/index.mjs']

function createResolver(files: SourceFile[]) {
  const paths = new Set(files.filter(({ path }) => CODE.test(path)).map(({ path }) => path))
  const configs = new Map<string, { base?: string; paths: [string, string[]][] }>()
  const packages: { name: string; folder: string }[] = []
  for (const { path, content } of files) {
    const folder = folderOf(path)
    if (/(^|\/)(ts|js)config\.json$/.test(path) && !(configs.has(folder) && path.endsWith('jsconfig.json'))) {
      const options = parseObject(content)?.compilerOptions as { baseUrl?: unknown; paths?: unknown } | undefined
      const base = typeof options?.baseUrl === 'string' ? join(folder, options.baseUrl) : undefined
      const entries = Object.entries((options?.paths ?? {}) as Record<string, unknown>)
        .map(([key, targets]): [string, string[]] => [key, (Array.isArray(targets) ? targets : []).filter((t) => typeof t === 'string').map((t) => join(base ?? folder, t))])
      configs.set(folder, { base, paths: entries })
    } else if (/(^|\/)package\.json$/.test(path)) {
      const name = parseObject(content)?.name
      if (typeof name === 'string') packages.push({ name, folder })
    }
  }

  const find = (target: string) => {
    const bases = /\.[cm]?jsx?$/.test(target) ? [target, target.replace(/\.([cm]?)js(x?)$/, '.$1ts$2'), target.replace(/\.js$/, '.tsx')] : [target]
    return bases.flatMap((base) => EXTENSIONS.map((extension) => base + extension)).find((path) => paths.has(path))
  }
  return (from: string, source: string): string | undefined => {
    if (/^\.{1,2}(\/|$)/.test(source)) return find(join(folderOf(from), source))
    for (let folder = folderOf(from); ; folder = folderOf(folder)) {
      const config = configs.get(folder)
      for (const [key, targets] of config?.paths ?? []) {
        const [before, after] = key.split('*') as [string, string?]
        const matches = after === undefined ? source === key : source.startsWith(before) && source.endsWith(after) && source.length >= key.length - 1
        if (!matches) continue
        const rest = after === undefined ? '' : source.slice(before.length, source.length - after.length)
        const found = targets.map((target) => find(target.replace('*', () => rest))).find(Boolean)
        if (found) return found
      }
      const found = (config?.base !== undefined && find(join(config.base, source)))
        || (/^[@~]\//.test(source) && (find(join(folder, source.slice(2))) ?? find(join(folder, `src/${source.slice(2)}`))))
      if (found) return found
      if (!folder) break
    }
    for (const { name, folder } of packages) {
      if (source !== name && !source.startsWith(`${name}/`)) continue
      const rest = source.slice(name.length + 1)
      return find(join(folder, rest)) ?? find(join(folder, `src/${rest}`))
    }
    return undefined
  }
}

function join(folder: string, path: string): string {
  const parts = folder.split('/').filter(Boolean)
  for (const part of path.split('/')) {
    if (part === '..') parts.pop()
    else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/')
}
