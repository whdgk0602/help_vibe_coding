import type { SourceFile } from '../archive/read'
import { type Module, nameOf, type Node } from '../project/modules'
import { isPage, partsOf } from './bundle'
import { envFileValues, isProcessEnv, splits } from './config-env'

/** 서버가 그린 화면에 들어가 브라우저로 나가는 키 */
export interface RenderedKey {
  module: Module
  /** 키를 적었거나 환경 변수를 읽는 위치 */
  offset: number
  /** 환경 변수의 이름 */
  name?: string
  /** 화면 파일부터 키가 나가는 파일까지 */
  route: string[]
  /** value: 비밀 키인 것을 확인했다. name: 값을 모르고 이름만 비밀 키 같다. */
  found: 'value' | 'name'
  /** 거짓이면 실제로 화면에 들어가는지 알 수 없다. */
  sure: boolean
}

type Key = Omit<RenderedKey, 'route'>

/** 식의 값에서 알아야 하는 것. 키가 어디에 들어 있는지만 본다. */
interface Value {
  /** 이 값 자체에 든 키 */
  keys?: Key[]
  /** 객체의 속성이나 배열의 칸. '*'는 어느 것인지 모르는 것 */
  props?: Map<string, Value>
  /** 부르거나 그릴 수 있는 프로젝트의 함수 */
  call?: { module: Module; node: Node; scope: Scope }
  /** 브라우저 화면 파일이나 외부 패키지에서 가져온 것 */
  outside?: { path?: string; sure: boolean }
  /** import * as로 가져온 파일 */
  space?: string
  /** process.env */
  env?: boolean
}
interface Scope {
  module: Module
  names: Map<string, Value>
  parent?: Scope
}

const NONE: Value = {}
const SECRET_NAME = /SERVICE_ROLE|SECRET/
const SCREEN = /^((?:[^/]+\/)*?)(?:src\/)?app\/(?:.*\/)?(?:page|layout|template|loading|error|global-error|not-found|default)\.[jt]sx?$/
const DATA = /^(?:getServerSideProps|getStaticProps)$/
/** 감싸기만 하고 받은 함수를 그대로 돌려주는 것 */
const WRAPPERS = /^(?:cache|unstable_cache|memo|forwardRef)$/
/** 받은 글자가 결과에 그대로 남는 메서드 */
const KEEPS_TEXT = /^(?:toString|valueOf|trim|trimStart|trimEnd|concat|replace|replaceAll|padStart|padEnd|join)$/
const KEEPS_ITEMS = /^(?:filter|sort|toSorted|reverse|toReversed|slice|concat|flat)$/

/** 한 앱에서 따라갈 함수의 수. 넘으면 나머지는 보지 않는다. */
const MAX_CALLS = 3000
const MAX_DEPTH = 20

type KindOf = (text: string) => 'secret' | 'public' | 'other'

export function renderedKeys(modules: Map<string, Module>, files: SourceFile[], kindOf: KindOf): RenderedKey[] {
  // 비밀 키도, 그런 이름도 없는 프로젝트에서는 따라갈 것이 없다.
  if (!files.some(({ path, content }) => (modules.has(path) || /(^|\/)\.env[^/]*$/.test(path)) && (SECRET_NAME.test(content) || kindOf(content) === 'secret'))) return []
  const apps = new Map<string, Module[]>()
  for (const module of modules.values()) {
    if (module.directive) continue
    const app = SCREEN.exec(module.path)?.[1] ?? (isPage(module.path) ? module.path.replace(/(?:src\/)?pages\/.*$/, '') : undefined)
    if (app !== undefined) apps.set(app, [...(apps.get(app) ?? []), module])
  }
  const found = new Map<string, RenderedKey>()
  for (const [app, screens] of apps) {
    const renderer = new Renderer(modules, files, app.replace(/\/$/, ''), kindOf)
    for (const screen of screens) renderer.screen(screen)
    for (const [id, key] of renderer.found) if (!found.get(id)?.sure) found.set(id, key)
  }
  return [...found.values()]
}

class Renderer {
  readonly found = new Map<string, RenderedKey>()
  private readonly tops = new Map<string, Value>()
  private readonly done = new Map<string, Value>()
  private readonly ids = new WeakMap<object, number>()
  private nextId = 0
  private calls = 0
  private depth = 0
  /** 지금 그리는 파일들 */
  private route: string[] = []
  /** 어느 쪽이 실행되는지 모르는 조건 안이면 거짓 */
  private sure = true

  constructor(private readonly modules: Map<string, Module>, private readonly files: SourceFile[], private readonly app: string, private readonly kindOf: KindOf) {}

  screen(module: Module) {
    this.route = [module.path]
    if (isPage(module.path)) {
      for (const part of partsOf(module).parts) for (const name of part.exports) if (DATA.test(name)) this.emit(get(this.run(this.top(module, name), []), 'props'))
      return
    }
    this.emit(this.exported(module.path, 'metadata'))
    this.emit(this.run(this.exported(module.path, 'generateMetadata'), []))
    this.emit(this.run(this.exported(module.path, 'default'), []))
  }

  /** 값이 브라우저로 나간다. */
  private emit(value: Value, sure = true, path?: string) {
    const keys = keysIn(value)
    if (keys.length === 0) return
    const route = [...new Set(path ? [...this.route, path] : this.route)]
    for (const key of keys) {
      const id = `${key.module.path}:${key.offset}`
      const certain = key.sure && sure && this.sure
      const known = this.found.get(id)
      if (!known || (certain && !known.sure)) this.found.set(id, { ...key, route, sure: certain })
    }
  }

  /** 파일 맨 위에서 선언했거나 가져온 이름 */
  private top(module: Module, name: string): Value {
    const id = `${module.path}\n${name}`
    const known = this.tops.get(id)
    if (known) return known
    this.tops.set(id, NONE)
    let value = NONE
    const part = partsOf(module).parts.find((one) => one.declares.includes(name))
    const from = module.imported.get(name)
    const sure = this.sure
    this.sure = true
    if (part) {
      const scope: Scope = { module, names: new Map() }
      if (part.node.type === 'VariableDeclarator') {
        this.bind(part.node.id, this.value(part.node.init, scope), scope)
        value = scope.names.get(name) ?? NONE
      } else value = this.value(part.node, scope)
    } else if (from) {
      const { resolved, missing, source } = from.ref
      if (!resolved) value = { outside: { sure: !missing && /^(?:next|react)(?:\/|$)/.test(source) } }
      else value = from.name === '*' ? { space: resolved } : this.exported(resolved, from.name)
    }
    this.sure = sure
    this.tops.set(id, value)
    return value
  }

  private exported(path: string, name: string, seen = new Set<string>()): Value {
    const module = this.modules.get(path)
    if (!module || seen.has(path)) return NONE
    seen.add(path)
    if (module.directive === 'use client') return { outside: { path, sure: true } }
    const { parts, aliases } = partsOf(module)
    const local = aliases.get(name)
    if (local !== undefined) return this.top(module, local)
    const part = parts.find((one) => one.exports.includes(name))
    if (part) return part.declares.includes(name) ? this.top(module, name) : this.value(part.node, { module, names: new Map() })
    for (const ref of module.imports) {
      const inner = ref.reexports?.get(name)
      if (inner !== undefined) return !ref.resolved ? { outside: { sure: false } } : inner === '*' ? { space: ref.resolved } : this.exported(ref.resolved, inner, seen)
    }
    for (const ref of module.imports) {
      const value = ref.reexports?.get('*') === '*' && ref.resolved ? this.exported(ref.resolved, name, seen) : NONE
      if (value !== NONE) return value
    }
    return NONE
  }

  private lookup(name: string, scope: Scope): Value {
    for (let at: Scope | undefined = scope; at; at = at.parent) {
      const value = at.names.get(name)
      if (value) return value
    }
    return this.top(scope.module, name)
  }

  private member(value: Value, name: string | undefined, scope: Scope, node: Node): Value {
    if (value.env) return name === undefined ? NONE : this.variable(name, scope.module, node)
    if (value.space) return name === undefined ? NONE : this.exported(value.space, name)
    // Context.Provider처럼 가져온 것의 일부도 화면이다.
    if (value.outside) return { outside: value.outside }
    return name === undefined ? merge([...(value.props?.values() ?? [])]) : get(value, name)
  }

  /** process.env.X */
  private variable(name: string, module: Module, node: Node): Value {
    if (name.startsWith('NEXT_PUBLIC_')) return NONE
    const kinds = envFileValues(this.files, this.app, name).map(this.kindOf)
    const found = kinds.includes('secret') ? 'value' : !kinds.includes('public') && SECRET_NAME.test(name) ? 'name' : undefined
    return found ? { keys: [{ module, offset: node.start, name, found, sure: this.sure }] } : NONE
  }

  private text(text: string, node: Node, scope: Scope): Value {
    return this.kindOf(text) === 'secret' ? { keys: [{ module: scope.module, offset: node.start, found: 'value', sure: this.sure }] } : NONE
  }

  /** 어느 쪽인지 모르는 조건 안에서 계산한다. */
  private maybe<T>(unsure: boolean, work: () => T): T {
    const before = this.sure
    if (unsure) this.sure = false
    const result = work()
    this.sure = before
    return result
  }

  private value(node: Node | null | undefined, scope: Scope): Value {
    if (!node) return NONE
    switch (node.type) {
      case 'StringLiteral': return this.text(node.value, node, scope)
      case 'TemplateLiteral': return flat([...(node.quasis as Node[]).map((one) => this.text(one.value.raw, one, scope)), ...(node.expressions as Node[]).map((one) => this.value(one, scope))])
      case 'Identifier': case 'JSXIdentifier': return this.lookup(node.name, scope)
      case 'TSAsExpression': case 'TSSatisfiesExpression': case 'TSNonNullExpression': case 'TSTypeAssertion': case 'ParenthesizedExpression': case 'JSXExpressionContainer': case 'JSXSpreadChild':
        return this.value(node.expression, scope)
      case 'AwaitExpression': case 'YieldExpression': return this.value(node.argument, scope)
      case 'ArrowFunctionExpression': case 'FunctionExpression': case 'FunctionDeclaration': case 'ObjectMethod':
        return { call: { module: scope.module, node, scope } }
      case 'JSXMemberExpression': return this.member(this.value(node.object, scope), node.property.name, scope, node)
      case 'MemberExpression': case 'OptionalMemberExpression': {
        if (isProcessEnv(node)) return { env: true }
        const { property } = node
        const name = !node.computed ? property.name : /^(?:String|Numeric)Literal$/.test(property.type) ? String(property.value) : undefined
        return this.member(this.value(node.object, scope), name, scope, node)
      }
      case 'ObjectExpression': return this.object(node, scope)
      case 'ArrayExpression': {
        const props = new Map<string, Value>()
        let spread = false
        ;(node.elements as (Node | null)[]).forEach((one, i) => {
          if (one?.type === 'SpreadElement') {
            spread = true
            put(props, '*', merge([...(this.value(one.argument, scope).props?.values() ?? [])]))
          } else put(props, spread ? '*' : String(i), this.value(one, scope))
        })
        return { props }
      }
      case 'LogicalExpression': {
        const left = this.value(node.left, scope)
        const right = this.maybe(splits(node.left), () => this.value(node.right, scope))
        // 키 && 'on'의 결과는 오른쪽이거나 빈 값이다.
        return node.operator === '&&' ? right : merge([left, right])
      }
      case 'ConditionalExpression':
        this.value(node.test, scope)
        return this.maybe(splits(node.test), () => merge([this.value(node.consequent, scope), this.value(node.alternate, scope)]))
      case 'BinaryExpression': {
        const sides = [this.value(node.left, scope), this.value(node.right, scope)]
        return node.operator === '+' ? flat(sides) : NONE
      }
      case 'SequenceExpression': return (node.expressions as Node[]).map((one) => this.value(one, scope)).at(-1) ?? NONE
      case 'AssignmentExpression': {
        const value = this.value(node.right, scope)
        if (node.left.type === 'Identifier')
          for (let at: Scope | undefined = scope; at; at = at.parent) {
            const known = at.names.get(node.left.name)
            if (known) at.names.set(node.left.name, merge([known, value]))
            if (known) break
          }
        return value
      }
      case 'UnaryExpression': case 'SpreadElement':
        this.value(node.argument, scope)
        return NONE
      case 'NewExpression':
        for (const one of node.arguments as Node[]) this.value(one, scope)
        return NONE
      case 'CallExpression': case 'OptionalCallExpression': return this.callValue(node, scope)
      case 'ImportExpression': return this.imported(node.source, scope)
      case 'JSXElement': return this.element(node, scope)
      case 'JSXFragment': return this.children(node, scope)
      default: return NONE
    }
  }

  private object(node: Node, scope: Scope): Value {
    const props = new Map<string, Value>()
    for (const p of node.properties as Node[]) {
      if (p.type === 'SpreadElement') for (const [name, value] of this.value(p.argument, scope).props ?? []) put(props, name, value, name !== '*')
      else {
        const value = this.value(p.type === 'ObjectMethod' ? p : p.value, scope)
        if (p.computed) put(props, '*', value)
        else put(props, String(p.key.value ?? p.key.name), value, true)
      }
    }
    return { props }
  }

  /** import()로 불러온 파일 */
  private imported(source: Node, scope: Scope): Value {
    const ref = source?.type === 'StringLiteral' ? scope.module.imports.find((one) => one.dynamic && one.source === source.value) : undefined
    return ref?.resolved ? { space: ref.resolved } : ref ? { outside: { sure: false } } : NONE
  }

  private callValue(node: Node, scope: Scope): Value {
    const { callee } = node
    if (callee.type === 'Import') return this.imported(node.arguments[0], scope)
    const args = (node.arguments as Node[]).map((one) => (one.type === 'SpreadElement' ? NONE : this.value(one, scope)))
    if (/^(?:Optional)?MemberExpression$/.test(callee.type) && !callee.computed) {
      const name = callee.property.name as string
      const owner = callee.object.type === 'Identifier' ? (callee.object.name as string) : ''
      if (owner === 'JSON' && name === 'stringify') return flat(args.slice(0, 1))
      if (owner === 'Promise' && name === 'resolve') return args[0] ?? NONE
      if (owner === 'Promise' && name === 'all') return args[0] ?? NONE
      if (owner === 'Object' && name === 'assign') return merge(args)
      const target = this.value(callee.object, scope)
      if (name === 'then') return args[0]?.call ? this.run(args[0], [target]) : NONE
      if (name === 'catch' || name === 'finally') return target
      const made = this.member(target, name, scope, callee)
      if (made.call) return this.run(made, args)
      if (made.outside) return this.created(name, args, scope)
      if (name === 'bind') return flat(args.slice(1))
      if (target.keys && KEEPS_TEXT.test(name)) return flat([target, ...args])
      if (target.props) {
        const items = merge([...target.props.values()])
        if (name === 'join') return flat([items])
        if (KEEPS_ITEMS.test(name)) return { props: new Map([['*', merge([items, ...args.map((one) => one.props ? merge([...one.props.values()]) : NONE)])]]) }
        if (/^(?:find|findLast|at|pop|shift)$/.test(name)) return items
        if (args[0]?.call) return { props: new Map([['*', this.run(args[0], [items])]]) }
      }
      // supabase.from(...).select().then(...)처럼 결과를 모르는 함수에 넘긴 함수도 실행된다.
      for (const one of args) if (one.call) this.run(one, [])
      return NONE
    }
    const target = this.value(callee, scope)
    if (target.call) return this.run(target, args)
    const name = (callee.name ?? '') as string
    if (WRAPPERS.test(name) && args[0]?.call) return args[0]
    if (name === 'String') return flat(args.slice(0, 1))
    const imported = target.outside ? scope.module.imported.get(name) : undefined
    if (imported && ((imported.ref.source === 'next/dynamic' && imported.name === 'default') || (imported.ref.source === 'react' && imported.name === 'lazy'))) {
      const loaded = args[0]?.call ? this.run(args[0], []) : NONE
      return loaded.space ? this.exported(loaded.space, 'default') : loaded.outside || loaded.call ? loaded : get(loaded, 'default')
    }
    if (imported?.ref.source === 'react') return this.created(imported.name, args, scope)
    for (const one of args) if (one.call) this.run(one, [])
    return NONE
  }

  /** createElement(C, { k }, ...자식) */
  private created(name: string, args: Value[], scope: Scope): Value {
    if (name !== 'createElement') {
      for (const one of args) if (one.call) this.run(one, [])
      return NONE
    }
    const [type = NONE, given = NONE, ...inner] = args
    this.draw(type, inner.length > 0 ? merge([given, { props: new Map([['children', merge(inner)]]) }]) : given, scope)
    return NONE
  }

  private children(node: Node, scope: Scope): Value {
    return merge((node.children as Node[]).map((one) => (one.type === 'JSXText' ? this.text(one.value, one, scope) : this.value(one, scope))))
  }

  private element(node: Node, scope: Scope): Value {
    const props = new Map<string, Value>()
    for (const one of node.openingElement.attributes as Node[]) {
      if (one.type === 'JSXSpreadAttribute') for (const [name, value] of this.value(one.argument, scope).props ?? []) put(props, name, value, name !== '*')
      else if (one.value) put(props, one.name.name?.name ?? one.name.name, this.value(one.value, scope), true)
    }
    const inner = this.children(node, scope)
    if (node.children.length > 0) put(props, 'children', inner, true)
    const { name } = node.openingElement
    this.draw(name.type === 'JSXIdentifier' && /^[a-z]/.test(name.name) ? NONE : this.value(name, scope), { props }, scope, name.type === 'JSXIdentifier' && /^[a-z]/.test(name.name))
    return NONE
  }

  /** 컴포넌트를 그린다. 서버 컴포넌트는 안으로 따라가고, 나머지는 받은 값이 화면 데이터에 들어간다. */
  private draw(type: Value, props: Value, scope: Scope, html = !type.call && !type.outside) {
    const before = this.route
    // 함수 안에서 그려도 그 코드가 있는 파일을 보여준다.
    if (this.route.at(-1) !== scope.module.path) this.route = [...this.route, scope.module.path]
    if (type.call) this.emit(this.run(type, [props]))
    else if (type.outside) this.emit(props, type.outside.sure, type.outside.path)
    else this.emit(props, html)
    this.route = before
  }

  /** 함수를 부른 결과 */
  private run(target: Value, args: Value[]): Value {
    if (!target.call) return NONE
    const { module, node, scope } = target.call
    const id = `${this.idOf(node)} ${this.idOf(scope)} ${this.sure} ${args.map((one) => this.sign(one)).join()}`
    const known = this.done.get(id)
    if (known) return known
    if (this.depth >= MAX_DEPTH || this.calls >= MAX_CALLS) return NONE
    this.calls++
    this.depth++
    this.done.set(id, NONE)
    const before = this.route
    if (this.route.at(-1) !== module.path) this.route = [...this.route, module.path]
    const inner: Scope = { module, names: new Map(), parent: scope }
    ;(node.params as Node[]).forEach((pattern, i) => this.bind(pattern, args[i] ?? NONE, inner))
    const returned: Value[] = []
    if (node.body.type === 'BlockStatement') this.statement(node.body, inner, returned)
    else returned.push(this.value(node.body, inner))
    const result = merge(returned)
    this.route = before
    this.depth--
    this.done.set(id, result)
    return result
  }

  private statement(node: Node | null | undefined, scope: Scope, returned: Value[]) {
    if (!node) return
    const visit = (one: Node | null | undefined, at = scope) => this.statement(one, at, returned)
    const inside = (): Scope => ({ module: scope.module, names: new Map(), parent: scope })
    switch (node.type) {
      case 'BlockStatement': {
        const block = inside()
        const before = this.sure
        for (const one of node.body as Node[]) if (one.type === 'FunctionDeclaration') block.names.set(one.id.name, this.value(one, block))
        for (const one of node.body as Node[]) {
          visit(one, block)
          // if (process.env.NODE_ENV === 'production') return 다음의 코드도 갈라진다.
          if (one.type === 'IfStatement' && splits(one.test)) this.sure = false
        }
        this.sure = before
        return
      }
      case 'VariableDeclaration':
        for (const one of node.declarations as Node[]) this.bind(one.id, this.value(one.init, scope), scope)
        return
      case 'ReturnStatement':
        returned.push(this.value(node.argument, scope))
        return
      case 'ExpressionStatement':
        this.value(node.expression, scope)
        return
      case 'IfStatement':
        this.value(node.test, scope)
        this.maybe(splits(node.test), () => { visit(node.consequent); visit(node.alternate) })
        return
      case 'ForOfStatement': case 'ForInStatement': {
        const loop = inside()
        const items = this.value(node.right, scope)
        if (node.left.type === 'VariableDeclaration') this.bind(node.left.declarations[0].id, node.type === 'ForOfStatement' ? merge([...(items.props?.values() ?? [])]) : NONE, loop)
        visit(node.body, loop)
        return
      }
      case 'ForStatement': {
        const loop = inside()
        if (node.init?.type === 'VariableDeclaration') visit(node.init, loop)
        visit(node.body, loop)
        return
      }
      case 'WhileStatement': case 'DoWhileStatement': case 'LabeledStatement':
        visit(node.body)
        return
      case 'TryStatement':
        visit(node.block)
        visit(node.handler?.body)
        visit(node.finalizer)
        return
      case 'SwitchStatement':
        for (const one of node.cases as Node[]) for (const inner of one.consequent as Node[]) visit(inner)
    }
  }

  private bind(pattern: Node | null, value: Value, scope: Scope) {
    if (!pattern) return
    switch (pattern.type) {
      case 'Identifier':
        scope.names.set(pattern.name, value)
        return
      case 'AssignmentPattern':
        this.bind(pattern.left, merge([value, this.value(pattern.right, scope)]), scope)
        return
      case 'ObjectPattern': {
        const taken = new Set<string>()
        for (const p of pattern.properties as Node[]) {
          if (p.type === 'RestElement') this.bind(p.argument, { ...(value.props && { props: new Map([...value.props].filter(([name]) => !taken.has(name))) }) }, scope)
          else {
            const name = p.computed ? undefined : nameOf(p.key)
            if (name !== undefined) taken.add(name)
            this.bind(p.value, this.member(value, name, scope, p), scope)
          }
        }
        return
      }
      case 'ArrayPattern':
        ;(pattern.elements as (Node | null)[]).forEach((one, i) => {
          if (one?.type === 'RestElement') this.bind(one.argument, { props: new Map([['*', merge([...(value.props?.values() ?? [])])]]) }, scope)
          else this.bind(one, get(value, String(i)), scope)
        })
    }
  }

  private idOf(object: object): number {
    let id = this.ids.get(object)
    if (id === undefined) this.ids.set(object, id = this.nextId++)
    return id
  }

  /** 같은 값으로 다시 계산하지 않으려고 만드는 표시 */
  private sign(value: Value, depth = 0): string {
    if (depth > 4) return `#${this.idOf(value)}`
    const own = [
      ...(value.keys ?? []).map((key) => `${key.module.path}:${key.offset}:${key.sure}`),
      ...(value.call ? [`f${this.idOf(value.call.node)}:${this.idOf(value.call.scope)}`] : []),
      ...(value.outside ? [`o${value.outside.path ?? ''}${value.outside.sure}`] : []), ...(value.space ? [`s${value.space}`] : []), ...(value.env ? ['env'] : []),
    ]
    const props = [...(value.props ?? [])].map(([name, one]) => [name, this.sign(one, depth + 1)]).filter(([, one]) => one).map(([name, one]) => `${name}=${one}`)
    return own.length + props.length === 0 ? '' : `{${[...own, ...props.sort()].join(' ')}}`
  }
}

function get(value: Value, name: string): Value {
  const own = value.props?.get(name)
  const any = value.props?.get('*')
  return own && any ? merge([own, any]) : own ?? any ?? NONE
}

function put(props: Map<string, Value>, name: string, value: Value, replace = false) {
  const known = props.get(name)
  props.set(name, known && !replace ? merge([known, value]) : value)
}

/** 이 중 어느 값인지 모를 때 */
function merge(values: Value[]): Value {
  const some = values.filter((one) => one !== NONE)
  if (some.length < 2) return some[0] ?? NONE
  const props = new Map<string, Value>()
  for (const one of some) for (const [name, value] of one.props ?? []) put(props, name, value)
  const keys = unique(some.flatMap((one) => one.keys ?? []))
  const { call, outside, space, env } = Object.assign({}, ...some) as Value
  return { ...(keys.length > 0 && { keys }), ...(props.size > 0 && { props }), ...(call && { call }), ...(outside && { outside }), ...(space && { space }), ...(env && { env }) }
}

const unique = (keys: Key[]) => [...new Map(keys.map((key) => [`${key.module.path}:${key.offset}:${key.sure}`, key])).values()]

/** 글자 하나로 합쳐진 값 */
function flat(values: Value[]): Value {
  const keys = unique(values.flatMap((one) => keysIn(one)))
  return keys.length > 0 ? { keys } : NONE
}

function keysIn(value: Value, seen = new Set<Value>()): Key[] {
  if (seen.has(value)) return []
  seen.add(value)
  return [...(value.keys ?? []), ...[...(value.props?.values() ?? [])].flatMap((one) => keysIn(one, seen))]
}
