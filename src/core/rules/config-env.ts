import type { SourceFile } from '../archive/read'
import { folderOf } from '../project/detect'
import { children, type Module, nameOf, type Node, walk } from '../project/modules'

/** next.config의 env에 적힌 이름 하나와 값 하나. 이 이름을 쓰는 브라우저 코드에는 값이 그대로 들어간다. */
export interface ConfigEnv {
  name: string
  /** 이름이 적힌 위치. 값이 이 파일에 적혀 있으면 값의 위치 */
  offset: number
  source: 'literal' | 'env-file' | 'unknown'
  /** 읽은 값. 판정에만 쓰고 결과에 넣지 않는다. */
  text: string
  /** process.env에서 옮겨 담은 이름 */
  from?: string
}

export const isConfig = (path: string) => /(^|\/)next\.config\.[cm]?[jt]s$/.test(path)

export function readConfigEnv(module: Module, files: SourceFile[]): ConfigEnv[] {
  const declared = new Map<string, Node>()
  const exported: Node[] = []
  for (const statement of children(module.ast)) {
    const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
    for (const one of (declaration?.declarations ?? []) as Node[]) if (one.id.type === 'Identifier' && one.init) declared.set(one.id.name, one.init)
    if (declaration?.type === 'FunctionDeclaration') declared.set(declaration.id.name, declaration)
    if (statement.type === 'ExportDefaultDeclaration') exported.push(statement.declaration)
    const assigned = statement.type === 'ExpressionStatement' && statement.expression.type === 'AssignmentExpression' ? statement.expression : undefined
    if (assigned && module.content.slice(assigned.left.start, assigned.left.end) === 'module.exports') exported.push(assigned.right)
  }

  /** 식이 될 수 있는 값들. 감싸는 함수에 넘긴 설정과 설정을 돌려주는 함수도 푼다. */
  const values = (node: Node | null | undefined, seen = new Set<Node>()): Node[] => {
    if (!node || seen.has(node)) return []
    seen.add(node)
    const all = (nodes: (Node | null | undefined)[]) => nodes.flatMap((one) => values(one, seen))
    if (/^TS\w+Expression$|^TSTypeAssertion$|^ParenthesizedExpression$/.test(node.type)) return all([node.expression])
    if (node.type === 'Identifier') return all([declared.get(node.name)])
    if (node.type === 'AwaitExpression') return all([node.argument])
    if (node.type === 'LogicalExpression') return all([node.left, node.right])
    if (node.type === 'ConditionalExpression') return all([node.consequent, node.alternate])
    if (node.type === 'CallExpression') return all([...(node.arguments as Node[]), node.callee.type === 'CallExpression' ? node.callee : undefined])
    if (/Function/.test(node.type)) return node.body.type === 'BlockStatement' ? all(returned(node.body)) : all([node.body])
    return [node]
  }
  const properties = (node: Node): Node[] => values(node).filter((one) => one.type === 'ObjectExpression')
    .flatMap((object) => (object.properties as Node[]).flatMap((p) => (p.type === 'SpreadElement' ? spread(p.argument) : p.type === 'ObjectProperty' && !p.computed ? [p] : [])))
  const open = new Set<Node>()
  const spread = (node: Node): Node[] => {
    if (open.has(node)) return []
    open.add(node)
    const found = properties(node)
    open.delete(node)
    return found
  }

  const found: ConfigEnv[] = []
  for (const setting of exported.flatMap(spread)) {
    if (nameOf(setting.key) !== 'env') continue
    for (const entry of spread(setting.value)) {
      const name = nameOf(entry.key)
      for (const value of values(entry.value)) {
        const text = value.type === 'StringLiteral' ? value.value : value.type === 'TemplateLiteral' && value.expressions.length === 0 ? value.quasis[0].value.cooked : undefined
        const from = envName(value)
        if (typeof text === 'string') found.push({ name, offset: value.start, source: 'literal', text })
        else if (from) {
          const texts = envFileValues(files, folderOf(module.path), from)
          if (texts.length === 0) found.push({ name, offset: entry.start, source: 'unknown', text: '', from })
          for (const one of texts) found.push({ name, offset: entry.start, source: 'env-file', text: one, from })
        }
      }
    }
  }
  return found
}

/** 함수가 돌려주는 식. 안쪽 함수의 것은 뺀다. */
function returned(body: Node): Node[] {
  const found: Node[] = []
  walk(body, (node) => {
    if (/Function|Method$/.test(node.type)) return false
    if (node.type === 'ReturnStatement' && node.argument) found.push(node.argument)
    return undefined
  })
  return found
}

/** 설정 파일과 같은 폴더의 .env에 적힌 값. 예시 파일은 실제 값이 아니다. */
export function envFileValues(files: SourceFile[], folder: string, name: string): string[] {
  return files.filter(({ path }) => folderOf(path) === folder && /(^|\/)\.env[^/]*$/.test(path) && !/example|sample|template/i.test(path))
    .flatMap(({ content }) => [...content.matchAll(/^[ \t]*(?:export[ \t]+)?(\w+)[ \t]*=[ \t]*["'`]?([^\s"'`]+)/gm)].filter(([, key]) => key === name).map(([, , value]) => value!))
}

const isMember = (node: Node | undefined) => node !== undefined && /^(?:Optional)?MemberExpression$/.test(node.type)
export const isProcessEnv = (node: Node | undefined): boolean =>
  isMember(node) && !node!.computed && node!.property.name === 'env' && node!.object.type === 'Identifier' && node!.object.name === 'process'

/** process.env.X나 process.env['X']의 X. aliases는 process.env를 담은 변수 */
function envName(node: Node, aliases?: Set<string>): string | undefined {
  if (!isMember(node) || !(isProcessEnv(node.object) || (node.object.type === 'Identifier' && aliases?.has(node.object.name)))) return undefined
  if (node.computed) return node.property.type === 'StringLiteral' ? node.property.value : undefined
  return node.property.name
}

/** 서버인지 브라우저인지, 개발 중인지에 따라 갈라지는 조건. 어느 쪽이 빌드에 남는지는 계산하지 않는다. */
export function splits(test: Node): boolean {
  let found = false
  walk(test, (node) => {
    found ||= (node.type === 'UnaryExpression' && node.operator === 'typeof' && /^(?:window|document)$/.test(node.argument.name ?? '')) || envName(node) === 'NODE_ENV'
  })
  return found
}

/** 남는 구문이 쓰는 환경 변수. 값이 true면 빌드에 남는 것이 확실하다. */
export function envUses(module: Module, kept: Node[]): Map<string, boolean> {
  const aliases = new Set<string>()
  for (const statement of children(module.ast))
    for (const one of ((statement.declaration ?? statement).declarations ?? []) as Node[]) if (one.id.type === 'Identifier' && isProcessEnv(one.init)) aliases.add(one.id.name)
  const uses = new Map<string, boolean>()
  const stack = kept.map((node): [Node, boolean] => [node, true])
  while (stack.length > 0) {
    const [node, sure] = stack.pop()!
    const name = envName(node, aliases)
    if (name) uses.set(name, sure || uses.get(name) === true)
    const test = node.type === 'LogicalExpression' ? node.left : /^(?:If|While)Statement$|^ConditionalExpression$/.test(node.type) ? node.test : undefined
    let certain = sure && !(test && splits(test))
    for (const child of children(node)) {
      stack.push([child, child === test ? sure : certain])
      // if (typeof window !== 'undefined') return 다음의 코드도 갈라진다.
      if (node.type === 'BlockStatement' && child.type === 'IfStatement' && splits(child.test)) certain = false
    }
  }
  return uses
}
