import type { SourceFile } from '../archive/read'
import { children, type Module, nameOf, type Node } from '../project/modules'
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
  outside?: { path?: string; name?: string; source?: string; sure: boolean }
  /** import * as로 가져온 파일 */
  space?: string
  /** process.env */
  env?: boolean
  /** 그리면 화면이 되는 것. 실제로 표시되는 자리에 닿을 때 그린다. */
  drawn?: Drawn[]
  /** 확실히 아는 값. 처음에 닫혀 있는 창처럼 표시하지 않는 것을 가릴 때 쓴다. */
  known?: string | number | boolean | null | undefined
  /** props에 없는 속성은 넘기지 않은 것이 확실하다. */
  closed?: boolean
}
interface Drawn {
  type: Value
  props: Value
  html: boolean
  /** 브라우저 화면 파일이 그리면 참 */
  client: boolean
  sure: boolean
  route: string[]
}
interface Scope {
  module: Module
  names: Map<string, Value>
  parent?: Scope
}

const NONE: Value = {}
const UNDEFINED: Value = { known: undefined }
const SECRET_NAME = /SERVICE_ROLE|SECRET/
const SCREEN = /^((?:[^/]+\/)*?)(?:src\/)?app\/(?:.*\/)?(?:page|layout|template|loading|error|global-error|not-found|default)\.[jt]sx?$/
const DATA = /^(?:getServerSideProps|getStaticProps)$/
/** 감싸기만 하고 받은 함수를 그대로 돌려주는 것 */
const WRAPPERS = /^(?:cache|unstable_cache|memo|forwardRef)$/
/** 받은 글자가 결과에 그대로 남는 메서드 */
const KEEPS_TEXT = /^(?:toString|valueOf|trim|trimStart|trimEnd|concat|replace|replaceAll|padStart|padEnd|join)$/
const KEEPS_ITEMS = /^(?:filter|sort|toSorted|reverse|toReversed|slice|concat|flat)$/

/** 처음 그릴 때는 실행되지 않는 것 */
const LATER = /^use(?:Effect|LayoutEffect|InsertionEffect|ImperativeHandle)$/
const COMPARE = /^(?:[!=]==?|[<>]=?)$/

/** 한 앱에서 따라갈 함수의 수. 넘으면 나머지는 보지 않는다. */
const MAX_CALLS = 3000
const MAX_DEPTH = 20

type KindOf = (text: string) => 'secret' | 'public' | 'other'

export function renderedKeys(modules: Map<string, Module>, files: SourceFile[], kindOf: KindOf): RenderedKey[] {
  // 비밀 키도, 그런 이름도 없는 프로젝트에서는 따라갈 것이 없다.
  if (!files.some(({ path, content }) => (modules.has(path) || /(^|\/)\.env[^/]*$/.test(path)) && (SECRET_NAME.test(content) || kindOf(content) === 'secret'))) return []
  const apps = new Map<string, Module[]>()
  for (const module of modules.values()) {
    if (module.directive === 'use server') continue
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
  /** 브라우저 화면 파일을 그리는 중이면 참. 서버가 처음 그린 결과가 HTML에 들어간다. */
  private client = false
  private readonly shown = new Set<string>()

  constructor(private readonly modules: Map<string, Module>, private readonly files: SourceFile[], private readonly app: string, private readonly kindOf: KindOf) {}

  screen(module: Module) {
    this.route = [module.path]
    if (isPage(module.path)) {
      for (const part of partsOf(module).parts) for (const name of part.exports) if (DATA.test(name)) this.emit(get(this.run(this.top(module, name), []), 'props'))
      for (const statement of children(module.ast)) {
        const set = statement.type === 'ExpressionStatement' && statement.expression.type === 'AssignmentExpression' ? statement.expression : undefined
        if (set?.left.type === 'MemberExpression' && set.left.property.name === 'getInitialProps') this.emit(this.run(this.value(set.right, { module, names: new Map() }), []))
      }
      this.inClient(() => this.emit(this.run(this.exported(module.path, 'default'), [])))
      return
    }
    if (module.directive) {
      // 오류 화면은 서버가 처음 그릴 때 나오지 않는다.
      if (!/(?:^|\/)(?:global-)?error\.[jt]sx?$/.test(module.path)) this.inClient(() => this.emit(this.run(this.exported(module.path, 'default'), [])))
      return
    }
    this.emit(this.exported(module.path, 'metadata'))
    this.emit(this.run(this.exported(module.path, 'generateMetadata'), []))
    this.emit(this.run(this.exported(module.path, 'default'), []))
  }

  private inClient(work: () => void) {
    const before = this.client
    this.client = true
    work()
    this.client = before
  }

  /** 값이 브라우저로 나간다. */
  private emit(value: Value, sure = true, path?: string) {
    for (const one of drawnIn(value)) this.draw(one, sure)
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
    if (name === 'undefined') return UNDEFINED
    const id = `${this.client} ${module.path}\n${name}`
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
        // let은 다른 곳에서 바뀔 수 있다.
        if ('known' in value && !isConst(module, part.node)) value = NONE
      } else value = this.value(part.node, scope)
    } else if (from) {
      const { resolved, missing, source } = from.ref
      if (!resolved) value = { outside: { source, sure: !missing && /^(?:next|react)(?:\/|$)/.test(source) } }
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
    if (module.directive === 'use client' && !this.client) return { outside: { path, name, sure: true } }
    if (module.directive === 'use server' && this.client) return NONE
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
    return this.kindOf(text) === 'secret' ? { keys: [{ module: scope.module, offset: node.start, found: 'value', sure: this.sure }] } : { known: text }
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
      case 'BooleanLiteral': case 'NumericLiteral': return { known: node.value }
      case 'NullLiteral': return { known: null }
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
          } else put(props, spread ? '*' : String(i), loosen(this.value(one, scope)))
        })
        return { props }
      }
      case 'LogicalExpression': {
        const left = this.value(node.left, scope)
        if ('known' in left) {
          const stops = node.operator === '&&' ? !left.known : node.operator === '||' ? left.known : left.known !== null && left.known !== undefined
          return stops ? left : this.value(node.right, scope)
        }
        const right = this.maybe(splits(node.left), () => this.value(node.right, scope))
        // 키 && 'on'의 결과는 오른쪽이거나 빈 값이다.
        return node.operator === '&&' ? ('known' in right ? NONE : right) : merge([left, right])
      }
      case 'ConditionalExpression': {
        const test = this.value(node.test, scope)
        if ('known' in test) return this.value(test.known ? node.consequent : node.alternate, scope)
        return this.maybe(splits(node.test), () => merge([this.value(node.consequent, scope), this.value(node.alternate, scope)]))
      }
      case 'BinaryExpression': {
        const sides = [this.value(node.left, scope), this.value(node.right, scope)]
        if (node.operator === '+') return flat(sides)
        return COMPARE.test(node.operator) && sides.every((one) => 'known' in one) ? { known: compare(node.operator, sides[0]!.known, sides[1]!.known) } : NONE
      }
      case 'SequenceExpression': return (node.expressions as Node[]).map((one) => this.value(one, scope)).at(-1) ?? NONE
      case 'AssignmentExpression': {
        const value = this.value(node.right, scope)
        if (node.left.type === 'Identifier') this.assign(node.left.name, value, scope)
        return value
      }
      case 'UpdateExpression':
        if (node.argument.type === 'Identifier') this.assign(node.argument.name, NONE, scope)
        return NONE
      case 'UnaryExpression': {
        // 화면은 서버에서 먼저 그린다.
        if (node.operator === 'typeof' && /^(?:window|document)$/.test(node.argument.name ?? '')) return { known: 'undefined' }
        const value = this.value(node.argument, scope)
        return node.operator === '!' && 'known' in value ? { known: !value.known } : NONE
      }
      case 'SpreadElement':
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

  private assign(name: string, value: Value, scope: Scope) {
    for (let at: Scope | undefined = scope; at; at = at.parent) {
      const known = at.names.get(name)
      if (known) at.names.set(name, merge([known, value]))
      if (known) return
    }
  }

  private object(node: Node, scope: Scope): Value {
    const props = new Map<string, Value>()
    for (const p of node.properties as Node[]) {
      if (p.type === 'SpreadElement') for (const [name, value] of this.value(p.argument, scope).props ?? []) put(props, name, value, name !== '*')
      else {
        const value = loosen(this.value(p.type === 'ObjectMethod' ? p : p.value, scope))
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
      if (made.outside) return this.react(name, args)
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
    if (name === 'Boolean' && args[0] && 'known' in args[0]) return { known: Boolean(args[0].known) }
    // 요청할 때 그리는 화면에서만 HTML에 들어간다.
    if (this.client && target.outside?.source === 'next/navigation' && name === 'useSearchParams') this.sure = false
    if (WRAPPERS.test(name) && args[0]?.call) return args[0]
    if (name === 'String') return flat(args.slice(0, 1))
    const imported = target.outside ? scope.module.imported.get(name) : undefined
    if (imported && ((imported.ref.source === 'next/dynamic' && imported.name === 'default') || (imported.ref.source === 'react' && imported.name === 'lazy'))) {
      const ssr = args[1]?.props?.get('ssr')
      if (this.client && ssr && 'known' in ssr && !ssr.known) return NONE
      const loaded = args[0]?.call ? this.run(args[0], []) : NONE
      return loaded.space ? this.exported(loaded.space, 'default') : loaded.outside || loaded.call ? loaded : get(loaded, 'default')
    }
    if (imported?.ref.source === 'react') return this.react(imported.name, args)
    for (const one of args) if (one.call) this.run(one, [])
    return NONE
  }

  /** react가 내보내는 함수. 상태는 처음 값만 본다. */
  private react(name: string, args: Value[]): Value {
    const [first = UNDEFINED, second = UNDEFINED, third] = args
    const made = (one: Value) => (one.call ? this.run(one, []) : one)
    if (name === 'useState') return { props: new Map([['0', made(first)]]) }
    if (name === 'useReducer') return { props: new Map([['0', third?.call ? this.run(third, [second]) : second]]) }
    if (name === 'useActionState') return { props: new Map([['0', second]]) }
    if (name === 'useOptimistic') return { props: new Map([['0', first]]) }
    if (name === 'useTransition') return { props: new Map([['0', { known: false }]]) }
    if (name === 'useMemo') return made(first)
    if (name === 'useRef') return { props: new Map([['current', first]]) }
    if (name === 'useSyncExternalStore') return third ? made(third) : NONE
    if (name === 'useCallback' || name === 'useDeferredValue' || WRAPPERS.test(name)) return first
    if (name === 'createContext') return { outside: { source: 'context', sure: true } }
    if (LATER.test(name)) return NONE
    if (name !== 'createElement') {
      for (const one of args) if (one.call) this.run(one, [])
      return NONE
    }
    const inner = args.slice(2)
    return this.drawing(first, inner.length > 0 ? merge([second, { props: new Map([['children', merge(inner)]]) }]) : second, 'known' in first)
  }

  private children(node: Node, scope: Scope): Value {
    return merge((node.children as Node[]).filter((one) => one.type !== 'JSXText' || one.value.trim()).map((one) => loosen(one.type === 'JSXText' ? this.text(one.value, one, scope) : this.value(one, scope))))
  }

  private element(node: Node, scope: Scope): Value {
    const props = new Map<string, Value>()
    let closed = true
    for (const one of node.openingElement.attributes as Node[]) {
      if (one.type === 'JSXSpreadAttribute') {
        closed = false
        for (const [name, value] of this.value(one.argument, scope).props ?? []) put(props, name, value, name !== '*')
      } else put(props, one.name.name?.name ?? one.name.name, one.value ? loosen(this.value(one.value, scope)) : { known: true }, true)
    }
    const inner = this.children(node, scope)
    if (node.children.length > 0) put(props, 'children', inner, true)
    const { name } = node.openingElement
    const html = name.type === 'JSXIdentifier' && /^[a-z]/.test(name.name)
    return this.drawing(html ? NONE : this.value(name, scope), { props, ...(closed && { closed }) }, html)
  }

  private drawing(type: Value, props: Value, html: boolean): Value {
    return { drawn: [{ type, props, html, client: this.client, sure: this.sure, route: this.route }] }
  }

  /** 컴포넌트를 그린다. 서버가 그리는 컴포넌트는 안으로 따라가고, 브라우저로 넘기는 값은 그대로 나간다. */
  private draw(one: Drawn, sure: boolean) {
    const { type, props, html, client } = one
    const certain = one.sure && sure
    const id = `${this.idOf(one)} ${certain}`
    if (this.shown.has(id) || this.depth >= MAX_DEPTH) return
    this.shown.add(id)
    const before = { route: this.route, sure: this.sure, client: this.client }
    this.route = one.route
    this.sure = certain
    this.client = client
    if (type.call) this.show(type, props)
    else if (type.outside?.path) {
      this.emit(props, true, type.outside.path)
      const { path, name = 'default' } = type.outside
      this.inClient(() => this.show(this.exported(path, name), props))
    } else if (!client) this.emit(props, type.outside?.sure ?? html)
    else if (html || (type.outside && type.outside.source !== 'context')) {
      const { action, formAction, ...shown } = Object.fromEntries([...(props.props ?? [])].filter(([name]) => !/^(?:key|ref|on[A-Z].*)$/.test(name)))
      this.emit({ props: new Map(Object.entries(shown)) }, type.outside?.sure ?? true)
      // 서버 액션에 묶은 값은 화면에 들어가는지 확인하지 못했다.
      this.emit(merge([action ?? NONE, formAction ?? NONE]), false)
    } else this.emit(get(props, 'children'), type.outside !== undefined)
    Object.assign(this, before)
  }

  private show(type: Value, props: Value) {
    if (!type.call) return
    this.depth++
    const result = this.run(type, [props])
    this.emit(result, true, type.call.module.path)
    this.depth--
  }

  /** 함수를 부른 결과 */
  private run(target: Value, given: Value[]): Value {
    if (!target.call) return NONE
    const args = given.map(loosen)
    const { module, node, scope } = target.call
    const id = `${this.idOf(node)} ${this.idOf(scope)} ${this.sure} ${this.client} ${args.map((one) => this.sign(one)).join()}`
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

  /** 여기서 함수가 끝나는 것이 확실하면 참 */
  private statement(node: Node | null | undefined, scope: Scope, returned: Value[]): boolean {
    if (!node) return false
    const visit = (one: Node | null | undefined, at = scope) => this.statement(one, at, returned)
    const inside = (): Scope => ({ module: scope.module, names: new Map(), parent: scope })
    switch (node.type) {
      case 'BlockStatement': {
        const block = inside()
        const before = this.sure
        for (const one of node.body as Node[]) if (one.type === 'FunctionDeclaration') block.names.set(one.id.name, this.value(one, block))
        let ended = false
        for (const one of node.body as Node[]) {
          ended = visit(one, block)
          if (ended) break
          // if (process.env.NODE_ENV === 'production') return 다음의 코드도 갈라진다.
          if (one.type === 'IfStatement' && splits(one.test) && !('known' in this.value(one.test, block))) this.sure = false
        }
        this.sure = before
        return ended
      }
      case 'VariableDeclaration':
        for (const one of node.declarations as Node[]) this.bind(one.id, one.init ? this.value(one.init, scope) : NONE, scope)
        return false
      case 'ReturnStatement':
        returned.push(node.argument ? this.value(node.argument, scope) : UNDEFINED)
        return true
      case 'ThrowStatement':
        return true
      case 'ExpressionStatement':
        this.value(node.expression, scope)
        return false
      case 'IfStatement': {
        const test = this.value(node.test, scope)
        if ('known' in test) return visit(test.known ? node.consequent : node.alternate)
        return this.maybe(splits(node.test), () => {
          const ended = [visit(node.consequent), visit(node.alternate)]
          return ended.every(Boolean)
        })
      }
      case 'ForOfStatement': case 'ForInStatement': {
        const loop = inside()
        const items = this.value(node.right, scope)
        if (node.left.type === 'VariableDeclaration') this.bind(node.left.declarations[0].id, node.type === 'ForOfStatement' ? merge([...(items.props?.values() ?? [])]) : NONE, loop)
        visit(node.body, loop)
        return false
      }
      case 'ForStatement': {
        const loop = inside()
        if (node.init?.type === 'VariableDeclaration') visit(node.init, loop)
        visit(node.body, loop)
        return false
      }
      case 'WhileStatement': case 'DoWhileStatement': case 'LabeledStatement':
        visit(node.body)
        return false
      case 'TryStatement':
        visit(node.block)
        visit(node.handler?.body)
        visit(node.finalizer)
        return false
      case 'SwitchStatement': {
        const on = this.value(node.discriminant, scope)
        let falls = false
        for (const one of node.cases as Node[]) {
          const test = one.test ? this.value(one.test, scope) : NONE
          if (!falls && 'known' in on && 'known' in test && on.known !== test.known) continue
          falls = !(one.consequent as Node[]).some((inner) => visit(inner) || inner.type === 'BreakStatement')
        }
        return false
      }
      default: return false
    }
  }

  private bind(pattern: Node | null, value: Value, scope: Scope) {
    if (!pattern) return
    switch (pattern.type) {
      case 'Identifier':
        scope.names.set(pattern.name, value)
        return
      case 'AssignmentPattern':
        this.bind(pattern.left, !('known' in value) ? merge([value, this.value(pattern.right, scope)]) : value.known === undefined ? this.value(pattern.right, scope) : value, scope)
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
      ...(value.outside ? [`o${value.outside.path ?? value.outside.source ?? ''}:${value.outside.name ?? ''}:${value.outside.sure}`] : []), ...(value.drawn ?? []).map((one) => `d${this.idOf(one)}`),
      ...('known' in value ? [`k${String(value.known)}`] : []), ...(value.closed ? ['c'] : []), ...(value.space ? [`s${value.space}`] : []), ...(value.env ? ['env'] : []),
    ]
    const props = [...(value.props ?? [])].map(([name, one]) => [name, this.sign(one, depth + 1)]).filter(([, one]) => one).map(([name, one]) => `${name}=${one}`)
    return own.length + props.length === 0 ? '' : `{${[...own, ...props.sort()].join(' ')}}`
  }
}

function get(value: Value, name: string): Value {
  const own = value.props?.get(name)
  const any = value.props?.get('*')
  return own && any ? merge([own, any]) : own ?? any ?? (value.closed ? UNDEFINED : NONE)
}

function put(props: Map<string, Value>, name: string, value: Value, replace = false) {
  const known = props.get(name)
  props.set(name, known && !replace ? merge([known, value]) : value)
}

/** 이 중 어느 값인지 모를 때 */
function merge(values: Value[]): Value {
  const some = values.filter((one) => one !== NONE)
  const [first = NONE] = some
  if (values.length < 2 || ('known' in first && values.every((one) => 'known' in one && one.known === first.known))) return first
  if (some.length < 2 && !('known' in first) && !first.closed) return first
  const props = new Map<string, Value>()
  for (const name of new Set(some.flatMap((one) => [...(one.props?.keys() ?? [])]))) props.set(name, merge(some.map((one) => one.props?.get(name) ?? NONE)))
  const drawn = [...new Set(some.flatMap((one) => one.drawn ?? []))]
  const keys = unique(some.flatMap((one) => one.keys ?? []))
  const { call, outside, space, env } = Object.assign({}, ...some) as Value
  if (keys.length + props.size + drawn.length === 0 && !call && !outside && !space && !env) return NONE
  return { ...(keys.length > 0 && { keys }), ...(drawn.length > 0 && { drawn }), ...(props.size > 0 && { props }), ...(call && { call }), ...(outside && { outside }), ...(space && { space }), ...(env && { env }) }
}

/** 글자와 숫자는 종류가 많아 넘길 때마다 다시 계산하게 된다. 켜짐과 꺼짐만 남긴다. */
const loosen = (value: Value): Value => (typeof value.known === 'number' || (typeof value.known === 'string' && value.known) ? NONE : value)

const isConst = (module: Module, declarator: Node) => children(module.ast).some((statement) => {
  const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
  return declaration?.type === 'VariableDeclaration' && declaration.kind === 'const' && declaration.declarations.includes(declarator)
})

function compare(operator: string, left: Value['known'], right: Value['known']): boolean {
  switch (operator) {
    case '===': return left === right
    case '!==': return left !== right
    case '==': return left == right
    case '!=': return left != right
    case '<': return left! < right!
    case '<=': return left! <= right!
    case '>': return left! > right!
    default: return left! >= right!
  }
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

function drawnIn(value: Value, seen = new Set<Value>()): Drawn[] {
  if (seen.has(value)) return []
  seen.add(value)
  return [...(value.drawn ?? []), ...[...(value.props?.values() ?? [])].flatMap((one) => drawnIn(one, seen))]
}
