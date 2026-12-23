import { children, type Module, nameOf, type Node, walk } from '../project/modules'
import { hasSecret } from './secrets'
import { and, either, EMPTY, equals, ERROR, FALSE, MADE, member, NONE, not, object, OK, or, provesLogin, SAFE, TRUE, TRUTHY, type Value } from './value'

export interface TraceEvent {
  /** client: Supabase 클라이언트를 만듦. auth: 로그인이나 서명 확인. session: getSession()만 확인. unknown: 읽지 못한 파일로 이어짐 */
  kind: 'client' | 'auth' | 'session' | 'read' | 'write' | 'unknown'
  module: Module
  node: Node
  /** 로그인하지 않은 사람은 여기까지 올 수 없는지 */
  guarded: boolean
}

export interface Trace {
  /** 실행 순서대로 */
  events: TraceEvent[]
  /** RLS를 우회하는 클라이언트를 쓰는지 */
  admin: boolean
  /** 막아 주는 확인이 한 번이라도 있는지 */
  gated: boolean
  /** 정상으로 끝났으면 로그인이 확인된 것인지 */
  after: boolean
  /** 정상으로 끝나지 않는지 */
  dead: boolean
  returns: Value
  /** 받은 함수 → 로그인을 확인한 뒤에만 부르는지 */
  passed: Map<string, boolean>
}

const emptyTrace = (): Trace => ({ events: [], admin: false, gated: false, after: false, dead: false, returns: NONE, passed: new Map() })

export interface Binding {
  module: Module
  node: Node
}

const WRITES = /^(insert|update|upsert|delete)$/
const NOT_TABLES = /^(Array|Buffer|Object|Observable|\w+Array)$/
const ADMIN_KEY = /SERVICE_ROLE|SERVICE_KEY|SUPABASE_(?!JWT)\w*SECRET/
const SECRET_NAME = /^(?!NEXT_PUBLIC_)\w*(SECRET|TOKEN|KEY|PASSWORD)/
const STOPS = /^(redirect|permanentRedirect|notFound|unauthorized|forbidden)$/

export const isFunction = (node: Node) => /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod)$/.test(node.type)
const isClass = (node: Node) => /^Class(Declaration|Expression)$/.test(node.type)
const isMember = (node: Node) => /^(Optional)?MemberExpression$/.test(node.type)
const isCall = (node: Node) => /^(Optional)?CallExpression$/.test(node.type)
const propertyOf = (node: Node): string | undefined =>
  (isMember(node) ? (node.computed ? (node.property.type === 'StringLiteral' ? node.property.value : undefined) : node.property.name) : undefined)

/** 함수가 하는 일을, 호출하는 프로젝트 함수까지 따라가며 순서대로 모은다. */
export class Tracer {
  private readonly done = new Map<Node, Trace>()
  private readonly tops = new Map<Module, Map<string, Node>>()

  constructor(private readonly modules: Map<string, Module>, private readonly unparsed: Set<string>) {}

  /** 지금 따라가는 함수 → 깊이 */
  private readonly active = new Map<Node, number>()
  /** 서로 부르는 함수를 따라가던 중에 나온 불완전한 결과. 고리의 첫 함수가 끝나면 버린다. */
  private readonly partial = new Map<Node, { trace: Trace; lowest: number }>()
  private lowest = Infinity

  trace({ module, node }: Binding): Trace {
    const known = this.done.get(node)
    if (known) return known
    const partial = this.partial.get(node)
    const again = this.active.get(node) ?? partial?.lowest
    if (again !== undefined) {
      this.lowest = Math.min(this.lowest, again)
      return partial?.trace ?? emptyTrace()
    }
    const depth = this.active.size
    const outer = this.lowest
    this.lowest = Infinity
    this.active.set(node, depth)
    const trace = emptyTrace()
    new Unit(this, module, node, trace).run()
    this.active.delete(node)
    if (this.lowest >= depth) {
      this.done.set(node, trace)
      for (const [key, { lowest }] of this.partial) if (lowest >= depth) this.partial.delete(key)
      this.lowest = outer
    } else {
      this.partial.set(node, { trace, lowest: this.lowest })
      this.lowest = Math.min(outer, this.lowest)
    }
    return trace
  }

  private evaluating = false

  /** 인자의 값을 알 때 함수의 결과. isCtx(value)처럼 받은 값을 판별하는 함수에 쓴다. */
  evaluate({ module, node }: Binding, args: Value[]): Outcome | undefined {
    if (this.evaluating) return undefined
    this.evaluating = true
    try {
      return new Unit(this, module, node, emptyTrace()).runWith(args)
    } finally {
      this.evaluating = false
    }
  }

  /** ZIP에 없는 프로젝트 파일에서 가져온 이름인지 */
  isMissing(module: Module, name: string): boolean {
    return module.imported.get(name)?.ref.missing === true
  }

  /** 부르면 실행되는 코드. cache(fn)처럼 그대로 감싸기만 한 함수는 벗긴다. */
  callable(module: Module, name: string, property?: string): Binding | 'unknown' | undefined {
    const found = this.resolve(module, name, property)
    if (!found || found === 'unknown' || !isCall(found.node)) return found
    const { callee, arguments: args } = found.node
    if (!/^(cache|unstable_cache|memoize|once)$/.test(callee.name ?? propertyOf(callee) ?? '') || !args[0]) return found
    if (isFunction(args[0])) return { module: found.module, node: args[0] }
    return args[0].type === 'Identifier' ? this.resolve(found.module, args[0].name) : found
  }

  /** 파일 맨 위에서 선언한 이름 → 함수나 값 */
  private topLevel(module: Module): Map<string, Node> {
    let names = this.tops.get(module)
    if (names) return names
    names = new Map()
    for (const statement of module.ast.body as Node[]) {
      const declaration: Node = /^Export(Named|Default)Declaration$/.test(statement.type) && statement.declaration ? statement.declaration : statement
      if (/^(Function|Class)Declaration$/.test(declaration.type) && declaration.id) names.set(declaration.id.name, declaration)
      if (declaration.type === 'VariableDeclaration')
        for (const { id, init } of declaration.declarations as Node[]) if (init) for (const name of namesIn(id)) names.set(name, init)
    }
    this.tops.set(module, names)
    return names
  }

  /** 메서드 → 그 메서드가 있는 클래스 */
  private readonly owners = new Map<Node, Binding>()

  ownerOf(method: Node): Binding | undefined {
    return this.owners.get(method)
  }

  /** 클래스나 부모 클래스의 메서드 */
  methodOf(type: Binding, name: string, depth = 0): Binding | undefined {
    const member = (type.node.body.body as Node[]).find((m) => m.key && !m.computed && nameOf(m.key) === name)
    const node = member?.type === 'ClassMethod' ? member : member?.value && isFunction(member.value) ? (member.value as Node) : undefined
    if (node) {
      this.owners.set(node, type)
      return { module: type.module, node }
    }
    const { superClass } = type.node
    const parent = superClass?.type === 'Identifier' && depth < 5 ? this.resolve(type.module, superClass.name) : undefined
    return parent && parent !== 'unknown' && isClass(parent.node) ? this.methodOf(parent, name, depth + 1) : undefined
  }

  /** 이름이 가리키는 프로젝트 코드. 읽지 못한 파일이면 'unknown' */
  resolve(module: Module, name: string, property?: string): Binding | 'unknown' | undefined {
    const own = this.topLevel(module).get(name)
    if (own) return pick({ module, node: own }, property)
    const from = module.imported.get(name)
    if (from?.ref.missing) return 'unknown'
    if (!from?.ref.resolved) return undefined
    if (from.name === '*') return property === undefined ? undefined : this.exported(from.ref.resolved, property)
    const found = this.exported(from.ref.resolved, from.name)
    return found && found !== 'unknown' ? pick(found, property) : found
  }

  exported(path: string, name: string, seen = new Set<string>()): Binding | 'unknown' | undefined {
    if (this.unparsed.has(path)) return 'unknown'
    const module = this.modules.get(path)
    if (!module || seen.has(path)) return undefined
    seen.add(path)
    for (const statement of module.ast.body as Node[]) {
      if (statement.type === 'ExportDefaultDeclaration' && name === 'default') {
        const { declaration } = statement
        return declaration.type === 'Identifier' ? this.resolve(module, declaration.name) : { module, node: declaration }
      }
      if (statement.type !== 'ExportNamedDeclaration' || statement.source) continue
      const local = (statement.specifiers as Node[]).find((s) => nameOf(s.exported) === name)
      if (local) return this.resolve(module, nameOf(local.local))
      const { declaration } = statement
      if (declaration && (declaration.type === 'VariableDeclaration' ? (declaration.declarations as Node[]).some((d) => namesIn(d.id).includes(name)) : declaration.id?.name === name))
        return this.resolve(module, name)
    }
    for (const ref of module.imports) {
      const inner = ref.reexports?.get(name)
      if (inner && ref.missing) return 'unknown'
      if (inner && inner !== '*' && ref.resolved) return this.exported(ref.resolved, inner, seen)
    }
    for (const ref of module.imports) {
      const found = ref.reexports?.get('*') === '*' && ref.resolved ? this.exported(ref.resolved, name, seen) : undefined
      if (found) return found
    }
    if (module.imports.some((ref) => ref.missing && ref.reexports?.get('*') === '*')) return 'unknown'
    return this.commonJs(module, name)
  }

  /** module.exports = handler, exports.name = ... */
  private commonJs(module: Module, name: string): Binding | 'unknown' | undefined {
    for (const { expression } of module.ast.body as Node[]) {
      if (expression?.type !== 'AssignmentExpression' || !isMember(expression.left)) continue
      const { left, right } = expression
      const owner = left.object.name ?? propertyOf(left.object)
      const isWhole = left.object.name === 'module' && propertyOf(left) === 'exports'
      if (!isWhole && !(owner === 'exports' && propertyOf(left) === name)) continue
      const found = right.type === 'Identifier' ? this.resolve(module, right.name) : { module, node: right as Node }
      if (!isWhole || name === 'default' || !found || found === 'unknown') return found
      const picked = pick(found, name)
      if (picked !== found) return picked.node.type === 'Identifier' ? this.resolve(picked.module, picked.node.name) : picked
    }
    return undefined
  }

  /** 파일이 내보내는 이름. export *로 가져온 것도 포함한다. */
  exportNames(module: Module, seen = new Set<string>()): string[] {
    if (seen.has(module.path)) return []
    seen.add(module.path)
    const starred = module.imports.filter((ref) => ref.reexports?.get('*') === '*').flatMap(({ resolved }) => {
      const inner = resolved === undefined ? undefined : this.modules.get(resolved)
      return inner ? this.exportNames(inner, seen).filter((name) => name !== 'default') : []
    })
    return [...new Set([...starred, ...(module.ast.body as Node[]).flatMap((statement) => {
      if (statement.type === 'ExportDefaultDeclaration') return ['default']
      if (statement.type !== 'ExportNamedDeclaration' || statement.exportKind === 'type') return []
      const { declaration } = statement
      const declared = !declaration ? [] : declaration.type === 'VariableDeclaration' ? (declaration.declarations as Node[]).flatMap((d) => namesIn(d.id))
        : declaration.type === 'FunctionDeclaration' ? [declaration.id.name] : []
      return [...declared, ...(statement.specifiers as Node[]).filter((s) => s.exportKind !== 'type').map((s) => nameOf(s.exported))]
    })])]
  }
}

/** service.add처럼 객체의 함수 하나를 부르면 그 함수만 본다. */
function pick(binding: Binding, property?: string): Binding {
  if (property === undefined || binding.node.type !== 'ObjectExpression') return binding
  const member = (binding.node.properties as Node[]).find((p) => p.type !== 'SpreadElement' && !p.computed && nameOf(p.key) === property)
  return member ? { module: binding.module, node: member.type === 'ObjectMethod' ? member : member.value } : binding
}

/** 변수 선언이나 매개변수에 적힌 이름 */
function namesIn(pattern: Node | null): string[] {
  if (!pattern) return []
  if (pattern.type === 'Identifier') return [pattern.name]
  if (pattern.type === 'ObjectPattern') return (pattern.properties as Node[]).flatMap((p) => namesIn(p.type === 'RestElement' ? p.argument : p.value))
  if (pattern.type === 'ArrayPattern') return (pattern.elements as (Node | null)[]).flatMap(namesIn)
  if (pattern.type === 'AssignmentPattern') return namesIn(pattern.left)
  if (pattern.type === 'RestElement') return namesIn(pattern.argument)
  if (pattern.type === 'TSParameterProperty') return namesIn(pattern.parameter)
  return []
}

/** 이름을 값으로 쓰는지. x.name의 name이나 { name: x }의 name은 아니다. */
const isReference = (node: Node, parent: Node | undefined) =>
  node.type === 'Identifier' && !(parent && ((isMember(parent) && parent.property === node && !parent.computed)
    || (/^(ObjectProperty|ObjectMethod|ClassMethod|ClassProperty)$/.test(parent.type) && parent.key === node && !parent.computed && !parent.shorthand)
    || (parent.type === 'VariableDeclarator' && parent.id === node)))

function contains(node: Node, test: (node: Node) => boolean): boolean {
  let found = false
  walk(node, (n) => {
    found ||= test(n)
    return !found
  })
  return found
}

interface State {
  /** 로그인하지 않은 사람은 여기까지 올 수 없다 */
  guarded: boolean
  /** 여기까지 오지 않는다 */
  dead: boolean
  env: Map<string, Value>
}

const copy = (state: State): State => ({ ...state, env: new Map(state.env) })

function join(a: State, b: State): State {
  if (a.dead) return b
  if (b.dead) return a
  const env = new Map<string, Value>()
  for (const [name, value] of a.env) if (b.env.has(name)) env.set(name, either(value, b.env.get(name)!))
  return { guarded: a.guarded && b.guarded, dead: false, env }
}

interface Outcome {
  /** 정상으로 끝났으면 로그인이 확인된 것인지 */
  after: boolean
  dead: boolean
  value: Value
}

/** 안에서 다시 대입하는 변수 */
function assignedIn(node: Node): string[] {
  const names: string[] = []
  walk(node, (n) => {
    if (n.type === 'AssignmentExpression') names.push(...namesIn(n.left))
    if (n.type === 'UpdateExpression') names.push(...namesIn(n.argument))
  })
  return names
}

function literalOf(node: Node): { value: unknown } | undefined {
  if (/^(String|Numeric|Boolean)Literal$/.test(node.type)) return { value: node.value }
  return node.type === 'NullLiteral' || (node.type === 'Identifier' && node.name === 'undefined') ? { value: null } : undefined
}

/** 함수 하나 또는 값 하나를 실행 순서대로 따라간다. */
class Unit {
  private readonly locals = new Map<string, Node | undefined>()
  private readonly functions = new Map<string, Node[]>()
  /** 안쪽 함수가 바꾸는 변수. 언제 바뀌는지 알 수 없다. */
  private readonly unstable = new Set<string>()
  private readonly params = new Set<string>()
  private readonly index = new Map<Node, TraceEvent>()
  private readonly outcomes = new Map<Node, Map<boolean, Outcome>>()
  private readonly running = new Set<Node>()
  private returns: { guarded: boolean; value: Value }[] = []
  private breaks: State[] = []
  private state: State = { guarded: false, dead: false, env: new Map() }

  constructor(private readonly tracer: Tracer, private readonly module: Module, private readonly root: Node, private readonly result: Trace) {
    walk(root, (node) => {
      if (isFunction(node)) {
        for (const name of (node.params as Node[]).flatMap(namesIn)) {
          this.locals.set(name, undefined)
          this.params.add(name)
        }
        if (node !== root) for (const name of assignedIn(node)) this.unstable.add(name)
      }
      if (/^(Function|Class)Declaration$/.test(node.type) && node.id && node !== root) this.locals.set(node.id.name, undefined)
      if (node.type === 'VariableDeclarator') for (const name of namesIn(node.id)) this.locals.set(name, node.init ?? undefined)
      const name = node.type === 'FunctionDeclaration' && node !== root ? node.id?.name : isNamedFunction(node) ? node.id.name : undefined
      if (name) this.functions.set(name, [...(this.functions.get(name) ?? []), node.type === 'FunctionDeclaration' ? node : node.init])
    })
  }

  run() {
    if (!isFunction(this.root)) {
      this.result.returns = this.visit(this.root, [])
      return
    }
    const { after, dead, value } = this.runFunction(this.root, [])
    Object.assign(this.result, { after, dead, returns: value })
  }

  runWith(args: Value[]): Outcome {
    return this.runFunction(this.root, [], args)
  }

  /** 함수의 본문을 지금 상태에서 실행한다. 바깥 상태는 바뀌지 않는다. */
  private runFunction(fn: Node, parents: Node[], args: (Value | undefined)[] = []): Outcome {
    const known = args.length === 0 ? this.outcomes.get(fn)?.get(this.state.guarded) : undefined
    if (known) return known
    if (this.running.has(fn)) return { after: false, dead: false, value: NONE }
    this.running.add(fn)
    const outer = { state: this.state, returns: this.returns, breaks: this.breaks }
    this.state = { ...copy(this.state), dead: false }
    this.returns = []
    this.breaks = []
    const inside = [...parents, fn]
    ;(fn.params as Node[]).forEach((param, i) => {
      for (const name of namesIn(param)) this.state.env.delete(name)
      if (args[i]) this.bind(param, args[i])
      else walk(param, (n) => { if (n.type === 'AssignmentPattern') this.visit(n.right, inside) })
    })
    const value = this.visit(fn.body, inside)
    if (!this.state.dead) this.finish(fn.body.type === 'BlockStatement' ? EMPTY : value, fn.async)
    const outcome: Outcome = {
      dead: this.returns.length === 0, after: this.returns.length > 0 && this.returns.every((r) => r.guarded),
      value: this.returns.length === 0 ? NONE : this.returns.map((r) => (r.guarded ? { ...SAFE, ...(r.value.wraps && { wraps: true }) } : r.value)).reduce(either),
    }
    Object.assign(this, outer)
    this.running.delete(fn)
    if (args.length === 0) this.outcomes.set(fn, (this.outcomes.get(fn) ?? new Map<boolean, Outcome>()).set(this.state.guarded, outcome))
    return outcome
  }

  private finish(value: Value, isAsync: boolean) {
    this.returns.push({ guarded: this.state.guarded || (isAsync && value.gate === true), value })
  }

  private guard() {
    this.state.guarded = true
    this.result.gated = true
  }

  /** 조건에 따라 갈라지는 코드를 실행하고, 끝난 상태를 돌려준다. */
  private branch(from: State, guarded: boolean, run: () => void): State {
    this.state = copy(from)
    if (guarded) this.guard()
    run()
    return this.state
  }

  private add(kind: TraceEvent['kind'], node: Node, module = this.module, guarded = false) {
    const known = this.index.get(node)
    if (known) {
      known.guarded &&= guarded || this.state.guarded
      return
    }
    const event: TraceEvent = { kind, node, module, guarded: guarded || this.state.guarded }
    this.index.set(node, event)
    this.result.events.push(event)
  }

  private bind(pattern: Node, value: Value) {
    if (pattern.type === 'Identifier') {
      const known = this.state.guarded ? { ...SAFE, ...(value.wraps && { wraps: true }) } : value
      if (this.unstable.has(pattern.name)) this.state.env.delete(pattern.name)
      else this.state.env.set(pattern.name, known)
    } else if (pattern.type === 'ObjectPattern') {
      for (const p of pattern.properties as Node[]) {
        if (p.type === 'RestElement') this.bind(p.argument, NONE)
        else this.bind(p.value, p.computed ? NONE : member(value, nameOf(p.key)))
      }
    } else if (pattern.type === 'ArrayPattern') (pattern.elements as (Node | null)[]).forEach((element, i) => element && this.bind(element, member(value, String(i))))
    else if (pattern.type === 'AssignmentPattern') this.bind(pattern.left, either(value, this.visit(pattern.right, [pattern])))
    else if (pattern.type === 'RestElement') this.bind(pattern.argument, NONE)
  }

  private visitAll(nodes: Node[], parents: Node[]) {
    for (const node of nodes) this.visit(node, parents)
  }

  private visit(node: Node, parents: Node[]): Value {
    if (this.state.dead) return NONE
    const inside = [...parents, node]
    const go = (child: Node | null | undefined) => (child ? this.visit(child, inside) : NONE)
    if (isCall(node) || node.type === 'NewExpression') return this.visitCall(node, parents)
    if (/^TS/.test(node.type) && node.expression) return go(node.expression)
    // 선언한 함수는 부르거나 넘기는 자리에서 본다.
    if (node.type === 'FunctionDeclaration') return NONE
    if (isFunction(node)) {
      this.runFunction(node, parents)
      return TRUTHY
    }
    switch (node.type) {
      case 'BlockStatement': case 'Program':
        this.visitAll(node.body, inside)
        return NONE
      case 'StringLiteral': case 'NumericLiteral': case 'BooleanLiteral': case 'NullLiteral': case 'TemplateElement':
        if (/^(StringLiteral|TemplateElement)$/.test(node.type)) {
          if (hasSecret(this.module.content.slice(node.start, node.end))) this.result.admin = true
          // requireEnv('SUPABASE_SERVICE_ROLE_KEY')
          if (/^[A-Z][A-Z0-9_]*$/.test(node.value) && ADMIN_KEY.test(node.value) && parents.at(-1) && isCall(parents.at(-1)!)) this.result.admin = true
        }
        if (node.type === 'TemplateElement') return NONE
        if (node.type === 'StringLiteral') return { ...(node.value ? TRUTHY : EMPTY), texts: [node.value] }
        return node.type === 'BooleanLiteral' ? (node.value ? TRUE : FALSE) : node.value ? TRUTHY : EMPTY
      case 'Identifier': case 'JSXIdentifier':
        return node.type === 'JSXIdentifier' || isReference(node, parents.at(-1)) ? this.visitName(node, parents) : NONE
      case 'MemberExpression': case 'OptionalMemberExpression': return this.visitMember(node, parents)
      case 'VariableDeclarator': {
        if (isNamedFunction(node)) return NONE
        if (node.init && isEnv(node.init) && node.id.type === 'ObjectPattern' && (node.id.properties as Node[]).some((p) => p.key && ADMIN_KEY.test(nameOf(p.key)))) this.result.admin = true
        const value = node.init ? go(node.init) : EMPTY
        if (!this.state.dead) this.bind(node.id, value)
        return NONE
      }
      case 'AssignmentExpression': {
        const before = node.operator === '=' ? undefined : go(node.left)
        const value = go(node.right)
        if (isMember(node.left)) go(node.left)
        else this.bind(node.left, before ? (node.operator === '||=' || node.operator === '??=' ? or(before, value) : NONE) : value)
        return value
      }
      case 'AwaitExpression': {
        const { gate, ...value } = go(node.argument)
        if (gate && !this.state.dead) this.guard()
        return value
      }
      case 'ReturnStatement': {
        const value = node.argument ? go(node.argument) : EMPTY
        if (this.state.dead) return NONE
        this.finish(value, [...parents].reverse().find(isFunction)?.async)
        this.state.dead = true
        return NONE
      }
      case 'ThrowStatement':
        go(node.argument)
        this.state.dead = true
        return NONE
      case 'BreakStatement': case 'ContinueStatement':
        if (node.type === 'BreakStatement') this.breaks.push(copy(this.state))
        this.state.dead = true
        return NONE
      case 'IfStatement': case 'ConditionalExpression': {
        const test = go(node.test)
        const from = this.state
        if (from.dead) return NONE
        let [a, b] = [NONE, NONE]
        const yes = this.branch(from, test.t, () => { a = go(node.consequent) })
        const no = this.branch(from, test.f, () => { b = go(node.alternate) })
        this.state = join(yes, no)
        if (test.t) a = SAFE
        if (test.f) b = SAFE
        return yes.dead ? b : no.dead ? a : either(a, b)
      }
      case 'LogicalExpression': {
        const left = go(node.left)
        const from = this.state
        if (from.dead) return NONE
        const isAnd = node.operator === '&&'
        let right = NONE
        const ran = this.branch(from, isAnd ? left.t : left.f, () => { right = go(node.right) })
        const skipped = this.branch(from, isAnd ? left.f : left.t, () => {})
        this.state = join(ran, skipped)
        return isAnd ? and(left, right) : or(left, right)
      }
      case 'UnaryExpression': {
        const value = go(node.argument)
        return node.operator === '!' ? not(value) : node.operator === 'void' ? EMPTY : NONE
      }
      case 'BinaryExpression': return this.visitBinary(node, go(node.left), go(node.right))
      case 'SequenceExpression': return (node.expressions as Node[]).map(go).at(-1) ?? NONE
      case 'ArrayExpression': {
        const values = (node.elements as (Node | null)[]).map(go)
        return { ...object(values.map((value, i) => [String(i), value])), ...(values.some((v) => v.gate) && { gate: true }) }
      }
      case 'ObjectExpression': return this.visitObject(node, parents)
      case 'TryStatement': return this.visitTry(node, inside)
      case 'SwitchStatement': return this.visitSwitch(node, inside)
      case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': case 'WhileStatement': case 'DoWhileStatement': case 'LabeledStatement':
        return this.visitLoop(node, inside)
      default:
        this.visitAll(children(node), inside)
        return NONE
    }
  }

  private visitName(node: Node, parents: Node[]): Value {
    const { name } = node
    if (name === 'undefined') return EMPTY
    const functions = this.functions.get(name)
    if (functions) {
      for (const fn of functions) this.runFunction(fn, parents)
      return TRUTHY
    }
    if (this.locals.has(name)) return this.state.env.get(name) ?? NONE
    return this.follow(name, undefined, node)
  }

  private visitMember(node: Node, parents: Node[]): Value {
    const property = propertyOf(node)
    if (ADMIN_KEY.test(property ?? '')) this.result.admin = true
    if (node.computed) this.visit(node.property, [...parents, node])
    if (node.object.type === 'Identifier' && !this.locals.has(node.object.name)) return this.follow(node.object.name, property, node.object)
    return this.read(node, this.visit(node.object, [...parents, node]))
  }

  /** user.id처럼 ?. 없이 읽으면 user가 없을 때 오류로 멈춘다. */
  private read(node: Node, from: Value): Value {
    const value = member(from, propertyOf(node))
    if (node.type === 'MemberExpression' && provesLogin(from) && !from.bool) this.guard()
    return value
  }

  /** later가 있으면 함수인 속성은 실행하지 않고 모아 둔다. */
  private visitObject(node: Node, parents: Node[], later?: (fn: Node, key: string) => void): Value {
    const inside = [...parents, node]
    const entries: [string, Value][] = []
    for (const p of node.properties as Node[]) {
      if (p.type === 'SpreadElement') {
        entries.push(...(this.visit(p.argument, inside).props ?? []), ['...', NONE])
        continue
      }
      if (p.computed) this.visit(p.key, [...inside, p])
      const value: Node = p.type === 'ObjectMethod' ? p : p.value
      if (later && this.isCallback(value) && !p.computed) later(value, nameOf(p.key))
      else {
        const known = this.visit(value, [...inside, p])
        entries.push([p.computed ? '...' : nameOf(p.key), known])
      }
    }
    return object(entries)
  }

  private visitBinary(node: Node, left: Value, right: Value): Value {
    const { operator } = node
    if (operator === 'instanceof') return { t: false, f: left.made === true || (left.t && left.f), bool: true }
    if (operator === 'in') {
      const inner = node.left.type === 'StringLiteral' ? member(right, node.left.value) : NONE
      return { ...inner, bool: true, props: undefined }
    }
    if (/^[<>]=?$/.test(operator)) return { t: provesLogin(left) || provesLogin(right), f: false, bool: true }
    if (!/^[!=]==?$/.test(operator)) return NONE
    let same: Value
    if (this.comparesSecret(node)) {
      this.add('auth', node)
      same = { ...OK, bool: true }
    } else {
      const [a, b] = [literalOf(node.left), literalOf(node.right)]
      same = b ? equals(left, right, b) : equals(right, left, a)
    }
    return operator.startsWith('!') ? not(same) : same
  }

  private forget(names: string[]) {
    for (const name of names) this.state.env.delete(name)
  }

  private visitTry(node: Node, parents: Node[]): Value {
    const from = copy(this.state)
    this.visit(node.block, parents)
    let end = this.state
    if (node.handler) {
      // 어디까지 실행하고 넘어왔는지 모르므로 시작할 때의 상태로 본다.
      this.state = copy(from)
      this.forget([...assignedIn(node.block), ...namesIn(node.handler.param)])
      this.visit(node.handler.body, parents)
      end = join(end, this.state)
    }
    this.state = end
    if (!node.finalizer) return NONE
    this.state = { ...copy(end), guarded: from.guarded, dead: false }
    this.visit(node.finalizer, parents)
    this.state = { ...this.state, guarded: end.guarded || this.state.guarded, dead: end.dead || this.state.dead }
    return NONE
  }

  private visitSwitch(node: Node, parents: Node[]): Value {
    this.visit(node.discriminant, parents)
    const from = this.state
    if (from.dead) return NONE
    const outer = this.breaks
    this.breaks = []
    let end: State = { ...from, dead: true }
    for (const one of node.cases as Node[]) {
      this.state = join(copy(from), end)
      if (one.test) this.visit(one.test, parents)
      this.visitAll(one.consequent, [...parents, one])
      end = this.state
    }
    const ends = [...this.breaks, end]
    if (!(node.cases as Node[]).some((c) => !c.test)) ends.push(copy(from))
    this.state = ends.reduce(join)
    this.breaks = outer
    return NONE
  }

  /** 한 번도 돌지 않거나 중간에 나올 수 있으므로, 안에서 확인한 것은 뒤에서 인정하지 않는다. */
  private visitLoop(node: Node, parents: Node[]): Value {
    const outer = this.breaks
    this.breaks = []
    if (node.init) this.visit(node.init, parents)
    if (node.right) this.visit(node.right, parents)
    this.forget(assignedIn(node))
    const from = copy(this.state)
    const test = node.test && node.type !== 'DoWhileStatement' ? this.visit(node.test, parents) : NONE
    if (test.t && !this.state.dead) this.guard()
    if (node.left) for (const name of node.left.type === 'VariableDeclaration' ? (node.left.declarations as Node[]).flatMap((d) => namesIn(d.id)) : namesIn(node.left)) this.state.env.delete(name)
    this.visit(node.body, parents)
    if (node.update) this.visit(node.update, parents)
    if (node.type === 'DoWhileStatement') this.visit(node.test, parents)
    this.state = join(from, this.state)
    this.breaks = outer
    return NONE
  }

  private isCallback(arg: Node): boolean {
    if (isFunction(arg)) return true
    if (arg.type !== 'Identifier') return false
    if (this.functions.has(arg.name)) return true
    if (this.locals.has(arg.name)) return false
    const found = this.tracer.resolve(this.module, arg.name)
    return found === 'unknown' || (found !== undefined && isFunction(found.node))
  }

  /** 받은 함수를 부르거나 넘기는 자리가 로그인을 확인한 뒤인지 적어 둔다. */
  private passes(node: Node) {
    const name = node.type === 'Identifier' ? node.name : isMember(node) && node.object.type === 'Identifier' ? node.object.name : undefined
    if (!name || !this.params.has(name) || this.state.dead) return
    const key = node.type === 'Identifier' ? name : `${name}.${propertyOf(node)}`
    this.result.passed.set(key, (this.result.passed.get(key) ?? true) && this.state.guarded)
  }

  /** 인자 → 부르는 함수 → 그 함수가 받은 콜백 순서로 본다. */
  private visitCall(node: Node, parents: Node[]): Value {
    const from = this.queries.length
    const value = this.runCall(node, parents)
    // from('a').select().eq('id', user.id)는 끝까지 이어 붙인 뒤에 요청을 보낸다.
    const parent = parents.at(-1)
    if (!(parent && isMember(parent) && parent.object === node)) for (const query of this.queries.splice(from)) if (!this.state.dead) this.add('read', query)
    return value
  }

  private readonly queries: Node[] = []

  private runCall(node: Node, parents: Node[]): Value {
    const inside = [...parents, node]
    const { callee } = node
    const args = node.arguments as Node[]
    const property = propertyOf(callee)
    const later: { fn: Node; index: number; key?: string }[] = []
    let receiver = NONE
    if (isMember(callee)) {
      if (callee.computed) this.visit(callee.property, [...inside, callee])
      if (callee.object.type !== 'Identifier' || this.locals.has(callee.object.name)) {
        receiver = this.visit(callee.object, [...inside, callee])
        this.read(callee, receiver)
      }
    } else if (callee.type !== 'Identifier') receiver = this.visit(callee, inside)
    this.passes(callee)
    const values = args.map((arg, index) => {
      this.passes(arg)
      if (this.isCallback(arg)) {
        later.push({ fn: arg, index })
        return TRUTHY
      }
      return arg.type === 'ObjectExpression' ? this.visitObject(arg, inside, (fn, key) => later.push({ fn, index, key })) : this.visit(arg, inside)
    })
    if (this.state.dead) return NONE

    const known = this.classify(node, callee, property, args)
    const target = this.targetOf(callee, property)
    let value = NONE
    let passed: Trace['passed'] | undefined
    if (target === 'unknown') {
      if (!known) this.add('unknown', node)
    } else if (target && isFunction(target.node)) {
      const trace = this.include(target, node, parents, true)
      passed = trace.passed
      value = trace.returns
      const judged = !trace.after && !trace.dead && values.some((v) => provesLogin(v) || v.props) ? this.tracer.evaluate(target, values) : undefined
      if (judged) value = judged.value
      const isAwaited = parents.at(-1)?.type === 'AwaitExpression'
      if (trace.dead && (!target.node.async || isAwaited)) this.state.dead = true
      if (trace.after || judged?.after) {
        value = { ...SAFE, ...(target.node.async && { gate: true }) }
        if (!target.node.async) this.guard()
      }
    } else if (target) value = this.enter(target, node, parents)
    else if (callee.type === 'Identifier' && this.functions.has(callee.name)) {
      const fns = this.functions.get(callee.name)!
      const outcomes = fns.map((fn) => this.runFunction(fn, parents))
      value = outcomes.map((o) => o.value).reduce(either)
      if (outcomes.every((o) => o.dead)) this.state.dead = true
      if (outcomes.every((o) => o.after)) {
        if (fns.every((fn) => fn.async)) value = { ...SAFE, gate: true }
        else if (fns.every((fn) => !fn.async)) this.guard()
      }
    }
    if (isMember(callee) && callee.object.type === 'Identifier' && !this.locals.has(callee.object.name) && target && target !== 'unknown' && isFunction(target.node))
      this.follow(callee.object.name, undefined, callee.object)
    if (this.state.dead) return NONE

    if (known) {
      if (known.kind === 'auth' || known.kind === 'session') {
        if (known.gate || this.isUsed(node, parents)) this.add(known.kind, node)
      } else if (known.kind === 'read' && isTable(node)) this.queries.push(node)
      else this.add(known.kind, node)
      value = known.value ?? value
      if (known.gate === 'now') this.guard()
      if (known.gate === 'await') value = { ...SAFE, gate: true }
    } else if (!target || target === 'unknown' || !isFunction(target.node)) value = this.valueOf(node, callee, property, receiver, values, value)
    const name = callee.type === 'Identifier' ? (callee.name as string) : property ?? ''
    if (values.some(provesLogin)) {
      // isAdmin(user), assertUser(user)
      if (/^(is|has|can|check|verify|validate|includes|allow|authorize)(?![a-z])/.test(name) && !(value.t && value.f)) value = { ...OK, bool: true }
      if (/^(assert|require|ensure|invariant)(?![a-z])/.test(name) && !this.locals.has(name)) this.guard()
    }
    if (parents.length === 0 && later.length === 0 && this.hidesHandlers(callee, args)) this.add('unknown', node)
    return this.runCallbacks(node, property, later, receiver, value, known?.kind === 'auth' && callee.type === 'Identifier', target, passed, inside)
  }

  private runCallbacks(node: Node, property: string | undefined, later: { fn: Node; index: number; key?: string }[], receiver: Value, value: Value,
    isAuthWrapper: boolean, target: Binding | 'unknown' | undefined, passed: Trace['passed'] | undefined, parents: Node[]): Value {
    let result = value
    const wraps = receiver.wraps || value.wraps
    for (const { fn, index, key } of later) {
      const outer = this.state.guarded
      if (wraps || (passed && this.runsGuarded(node, target, passed, index, key))) this.guard()
      if (property === 'use' || property === 'middleware') this.result.passed.delete('next')
      const first = property === 'then' ? receiver : isAuthWrapper ? object([['auth', OK]], NONE) : undefined
      let outcome: Outcome = { after: false, dead: false, value: NONE }
      if (isFunction(fn)) outcome = this.runFunction(fn, parents, first ? [first] : [])
      else if (this.functions.has(fn.name)) for (const one of this.functions.get(fn.name)!) outcome = this.runFunction(one, parents, first ? [first] : [])
      else {
        const found = this.tracer.resolve(this.module, fn.name)
        if (found === 'unknown') this.add('unknown', fn)
        else if (found) this.include(found, fn, parents, true)
      }
      this.state.guarded = outer
      if (index === 0 && property === 'then') result = { ...outcome.value, gate: receiver.gate || outcome.after }
      if (index === 0 && property === 'catch') result = { ...either(receiver, outcome.dead ? SAFE : outcome.value), gate: receiver.gate && outcome.dead }
      if (property === 'use' || property === 'middleware') {
        const calls = [...this.result.passed].filter(([name]) => /(^|\.)next$/.test(name))
        if (calls.length > 0 && calls.every(([, guarded]) => guarded)) result = { ...result, wraps: true }
      }
    }
    return wraps ? { ...result, wraps: true } : result
  }

  /** 넘긴 함수를 받는 쪽이 로그인을 확인한 뒤에만 부르는지 */
  private runsGuarded(node: Node, target: Binding | 'unknown' | undefined, passed: Map<string, boolean>, index: number, key?: string): boolean {
    if (!target || target === 'unknown') return false
    const param = (target.node.params as Node[] | undefined)?.[index]
    if (!param) return false
    const names = !key ? namesIn(param) : param.type === 'ObjectPattern'
      ? (param.properties as Node[]).filter((p) => p.key && nameOf(p.key) === key).flatMap((p) => namesIn(p.value)) : namesIn(param).map((name) => `${name}.${key}`)
    const calls = names.flatMap((name) => (passed.has(name) ? [passed.get(name)!] : []))
    return calls.length > 0 && calls.every(Boolean)
  }

  /** 부르는 프로젝트 함수나 값 */
  private targetOf(callee: Node, property: string | undefined): Binding | 'unknown' | undefined {
    const type = isMember(callee) && property !== undefined ? this.classOf(callee.object) : undefined
    const method = type && this.tracer.methodOf(type, property!)
    if (method) return method
    const name: string | undefined = callee.type === 'Identifier' ? callee.name : isMember(callee) && callee.object.type === 'Identifier' ? callee.object.name : undefined
    if (name !== undefined) return this.locals.has(name) ? undefined : this.tracer.callable(this.module, name, callee.type === 'Identifier' ? undefined : property)
    // withAuth(options)(handler)
    const inner = isCall(callee) && callee.callee.type === 'Identifier' && !this.locals.has(callee.callee.name) ? this.tracer.callable(this.module, callee.callee.name) : undefined
    if (!inner || inner === 'unknown' || !isFunction(inner.node)) return undefined
    let made: Node | undefined = isFunction(inner.node.body) ? inner.node.body : undefined
    walk(inner.node.body, (n) => { if (!made && n.type === 'ReturnStatement' && n.argument && isFunction(n.argument)) made = n.argument })
    return made && { module: inner.module, node: made }
  }

  private valueOf(node: Node, callee: Node, property: string | undefined, receiver: Value, values: Value[], value: Value): Value {
    const { name } = callee
    if (callee.type === 'Identifier' && !this.locals.has(name)) {
      if (STOPS.test(name)) this.state.dead = true
      if (name === 'Boolean' && values[0]) return { ...values[0], bool: true, props: undefined }
    }
    if (node.type === 'NewExpression') return { ...MADE, ...(value.wraps && { wraps: true }) }
    const owner = isMember(callee) ? callee.object.name : undefined
    if (owner === 'Promise' && property === 'all' && values[0]) return values[0]
    if (/Response$/.test(owner ?? '')) return MADE
    if (property === 'finally') return receiver
    const wraps = (receiver.wraps || value.wraps) && { wraps: true }
    return { ...(isMember(callee) && provesLogin(receiver) && property !== 'catch' ? OK : NONE), ...wraps }
  }

  /** 라우터 객체를 다른 패키지에 넘겨 만든 진입점. 무엇을 하는지 여기서는 보이지 않는다. */
  private hidesHandlers(callee: Node, args: Node[]): boolean {
    const source = callee.type === 'Identifier' ? this.module.imported.get(callee.name)?.ref : undefined
    if (!source || source.resolved || /auth|clerk/i.test(source.source)) return false
    return args.some((arg) => contains(arg, (n) => {
      if (n.type !== 'Identifier' || this.locals.has(n.name)) return false
      const found = this.tracer.resolve(this.module, n.name)
      return found !== undefined && found !== 'unknown' && (isCall(found.node) || found.node.type === 'NewExpression')
    }))
  }

  /** 이 식이 만들어 내는 객체의 클래스. 알 수 없으면 undefined */
  private classOf(node: Node, module = this.module, locals = this.locals, depth = 0): Binding | undefined {
    if (depth > 5) return undefined
    const next = (n: Node, m = module, l = locals) => this.classOf(n, m, l, depth + 1)
    if (node.type === 'AwaitExpression' || /^TS/.test(node.type)) return next(node.argument ?? node.expression)
    if (node.type === 'ThisExpression') return this.tracer.ownerOf(this.root)
    if (node.type === 'NewExpression' || node.type === 'Identifier') {
      const name = node.type === 'Identifier' ? node.name : node.callee.name
      if (!name) return undefined
      if (locals.has(name)) return node.type === 'Identifier' && locals.get(name) ? next(locals.get(name)!) : undefined
      const found = this.tracer.resolve(module, name)
      if (!found || found === 'unknown') return undefined
      if (isClass(found.node)) return found
      return node.type === 'Identifier' && !isFunction(found.node) ? next(found.node, found.module, new Map()) : undefined
    }
    if (!isCall(node)) return undefined
    const { callee } = node
    const found = callee.type === 'Identifier' && !locals.has(callee.name) ? this.tracer.resolve(module, callee.name)
      : isMember(callee) && callee.object.type === 'Identifier' && !locals.has(callee.object.name) ? this.tracer.resolve(module, callee.object.name, propertyOf(callee)) : undefined
    if (!found || found === 'unknown' || !isFunction(found.node)) return undefined
    // 객체를 만들어 돌려주는 함수
    let made: Binding | undefined
    walk(found.node, (n) => {
      if (n.type === 'ThrowStatement') return false
      if (!made && n.type === 'NewExpression') made = next(n, found.module, new Map())
      return undefined
    })
    walk(found.node, (n) => {
      const returned = n.type === 'ReturnStatement' ? n.argument : n === found.node && n.body.type !== 'BlockStatement' ? n.body : undefined
      if (!made && returned && contains(returned, isCall)) made = next(returned, found.module, new Map())
    })
    return made
  }

  /** 이름이 프로젝트 안의 값이면 그 값을 만드는 코드를 본다. 부르지 않은 함수는 실행되지 않는다. */
  private follow(name: string, property: string | undefined, node: Node): Value {
    if (this.locals.has(name)) return NONE
    const found = this.tracer.resolve(this.module, name, property)
    if (!found) return NONE
    if (found === 'unknown') {
      if (!this.tracer.isMissing(this.module, name)) this.add('unknown', node)
      return NONE
    }
    if (isFunction(found.node) || isClass(found.node) || found.node.type === 'ObjectExpression') return NONE
    const { returns } = this.include(found, node, [], false)
    return returns.wraps ? { ...NONE, wraps: true } : NONE
  }

  /** 함수가 아닌 것을 부르거나 new로 만든다. */
  private enter(found: Binding, node: Node, parents: Node[]): Value {
    if (!isClass(found.node)) {
      const { returns } = this.include(found, node, parents, true)
      return returns.wraps ? { ...NONE, wraps: true } : NONE
    }
    // 객체를 만들 때는 생성자와 속성의 초깃값만 실행된다.
    for (const one of found.node.body.body as Node[]) {
      const run = one.type === 'ClassMethod' && one.kind === 'constructor' ? one : one.type === 'ClassProperty' && one.value && !isFunction(one.value) ? one.value : undefined
      if (run) this.include({ module: found.module, node: run }, node, parents, true)
    }
    return NONE
  }

  /** 따라간 코드에서 일어나는 일을 이 자리에 넣는다. */
  private include(found: Binding, node: Node, parents: Node[], called: boolean): Trace {
    const trace = this.tracer.trace(found)
    this.result.admin ||= trace.admin
    const used = !called || trace.after || this.isUsed(node, parents)
    for (const event of [...trace.events])
      if ((event.kind !== 'auth' && event.kind !== 'session') || used) this.add(event.kind, event.node, event.module, event.guarded)
    this.result.gated ||= trace.gated && used
    return trace
  }

  private classify(node: Node, callee: Node, property: string | undefined, args: Node[]): Known | undefined {
    if (callee.type === 'Identifier') {
      const { name } = callee
      const source = this.module.imported.get(name)?.ref.source ?? ''
      if (/^(create(Server|Admin)?Client|SupabaseClient)$/.test(name)) return { kind: 'client' }
      if (name === 'constructEvent') return { kind: 'auth', gate: 'now' }
      if (name === 'jwtVerify' || (/^verify(Webhook|Token)$/.test(name) && source.startsWith('@clerk/'))) return { kind: 'auth', gate: 'await' }
      if (/^(getServerSession|timingSafeEqual)$/.test(name) || (name === 'getToken' && source.startsWith('next-auth'))) return { kind: 'auth', value: OK }
      if (/^(auth|currentUser|getAuth)$/.test(name) && /clerk|next-auth|(^|\/)auth(\.\w+)?$/.test(source))
        return { kind: 'auth', value: source.includes('clerk') && name !== 'currentUser' ? object(['userId', 'sessionId', 'orgId', 'sessionClaims'].map((key) => [key, OK]), NONE) : OK }
      if (name === 'fetch' && !this.locals.has(name)) return this.classifyFetch(args)
      return undefined
    }
    if (!property) return undefined
    const owner = propertyOf(callee.object) ?? callee.object.name
    if (owner === 'auth') {
      if (property === 'getClaims') return { kind: 'auth', value: object([['data', OK]], NONE) }
      if (/^(getUser|signInWithPassword|signInWithIdToken|verifyOtp|exchangeCodeForSession)$/.test(property))
        return { kind: 'auth', value: object([['data', object([['user', OK], ['session', OK]], NONE)], ['error', ERROR]], NONE) }
      if (property === 'getSession') return { kind: 'session' }
      if (property === 'protect') return { kind: 'auth', gate: 'await' }
    }
    if (property === 'getSession' && owner === 'api') return { kind: 'auth', value: OK }
    if (property === 'timingSafeEqual') return { kind: 'auth', value: OK }
    if (property === 'constructEvent') return { kind: 'auth', gate: 'now' }
    if (property === 'constructEventAsync') return { kind: 'auth', gate: 'await' }
    if (property === 'verify' && (/^jwt|jsonwebtoken$/i.test(String(owner)) || this.module.imports.some((i) => /^(svix|standardwebhooks)/.test(i.source)))) return { kind: 'auth', gate: 'now' }
    if (owner === 'admin' && isMember(callee.object) && propertyOf(callee.object.object) === 'auth') {
      this.result.admin = true
      return { kind: 'read' }
    }
    if (property === 'rpc') return { kind: 'write' }
    if (isTable(node)) return { kind: 'read' }
    return WRITES.test(property) && this.startsFromTable(callee.object) ? { kind: 'write' } : undefined
  }

  /** Supabase REST 주소로 직접 보내는 요청 */
  private classifyFetch(args: Node[]): Known | undefined {
    const has = (node: Node, test: (text: string) => boolean, depth = 0): boolean => contains(node, (n) =>
      ((n.type === 'StringLiteral' || n.type === 'TemplateElement') && test(n.type === 'StringLiteral' ? n.value : n.value.raw))
      || (n.type === 'Identifier' && depth < 3 && this.locals.get(n.name) !== undefined && has(this.locals.get(n.name)!, test, depth + 1)))
    if (!args[0] || !has(args[0], (text) => /\/(rest|storage)\/v1|\/auth\/v1\/admin/.test(text))) return undefined
    return { kind: args[1] && has(args[1], (text) => /^(POST|PUT|PATCH|DELETE)$/i.test(text)) ? 'write' : 'read' }
  }

  private startsFromTable(node: Node | undefined, depth = 0): boolean {
    for (let at = node; at;) {
      if (isTable(at)) return true
      if (isCall(at)) {
        const { callee } = at
        const target = this.targetOf(callee, propertyOf(callee))
        const made = callee.type === 'Identifier' && this.functions.has(callee.name) ? this.functions.get(callee.name)! : target && target !== 'unknown' && isFunction(target.node) ? [target.node] : []
        if (depth < 5 && made.some((fn) => returned(fn).some((n) => this.startsFromTable(n, depth + 1)))) return true
        at = callee
      } else if (isMember(at)) at = at.object
      else if (at.type === 'AwaitExpression') at = at.argument
      else if (/^TS/.test(at.type)) at = at.expression
      else return at.type === 'Identifier' && depth < 5 && this.startsFromTable(this.locals.get(at.name), depth + 1)
    }
    return false
  }

  /** 결과를 조건이나 값으로 쓰는지. 부르기만 하고 버리면 확인한 것이 아니다. */
  private isUsed(node: Node, parents: Node[]): boolean {
    let from = node
    for (const parent of [...parents].reverse()) {
      if (parent.type === 'ExpressionStatement' || (parent.type === 'UnaryExpression' && parent.operator === 'void')) return false
      const target: Node | undefined = parent.type === 'VariableDeclarator' ? parent.id : parent.type === 'AssignmentExpression' ? parent.left : undefined
      if (target) {
        const names = namesIn(target)
        return names.length === 0 || this.isReferenced(names, parent)
      }
      const passes = parent.type === 'AwaitExpression' || /^TS/.test(parent.type) || (isMember(parent) && parent.object === from) || parent.type === 'ParenthesizedExpression'
      if (!passes) return true
      from = parent
    }
    return true
  }

  private isReferenced(names: string[], declaration: Node): boolean {
    const look = (node: Node, parent?: Node): boolean =>
      node !== declaration && ((isReference(node, parent) && names.includes(node.name)) || children(node).some((child) => look(child, node)))
    return look(this.root)
  }

  /** 환경 변수의 비밀 값이나 서명을 요청에서 온 값과 비교하는지 */
  private comparesSecret({ left, right }: Node): boolean {
    // 비밀 값을 그대로 옮기거나 이어 붙이거나 해시한 것까지만 비밀 값으로 본다.
    const isSecretValue = (node: Node | undefined, depth = 0): boolean => {
      if (!node || depth > 8) return false
      const next = (n: Node | undefined) => isSecretValue(n, depth + 1)
      if (isMember(node)) return SECRET_NAME.test(propertyOf(node) ?? '') && isEnv(node.object)
      if (node.type === 'Identifier') return next(this.locals.get(node.name)) || (SECRET_NAME.test(node.name) && isEnv(this.locals.get(node.name)))
      if (node.type === 'TemplateLiteral') return (node.expressions as Node[]).some(next)
      if (node.type === 'BinaryExpression' || node.type === 'LogicalExpression') return next(node.left) || next(node.right)
      if (/^TS/.test(node.type)) return next(node.expression)
      if (node.type === 'AwaitExpression') return next(node.argument)
      if (!isCall(node)) return false
      const name = node.callee.name ?? propertyOf(node.callee)
      if (name === 'createHmac') return true
      if (isMember(node.callee) && /^(digest|update|toString|trim|toLowerCase|normalize)$/.test(name)) return next(node.callee.object) || (name === 'update' && (node.arguments as Node[]).some(next))
      return /^(from|String|encode|hash|sha256)$/.test(name) && (node.arguments as Node[]).some(next)
    }
    const isFixed = (node: Node) => /Literal$/.test(node.type) && !(node.type === 'TemplateLiteral' && node.expressions.length > 0)
      || (node.type === 'Identifier' && node.name === 'undefined') || node.type === 'UnaryExpression'
    return !isFixed(left) && !isFixed(right) && isSecretValue(left) !== isSecretValue(right)
  }
}

interface Known {
  kind: TraceEvent['kind']
  value?: Value
  /** 확인에 실패하면 오류로 멈춘다. await: 기다려야 멈춘다. */
  gate?: 'now' | 'await'
}

const isNamedFunction = (node: Node) => node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init && isFunction(node.init)

/** process.env, import.meta.env, env */
const isEnv = (node: Node | undefined): boolean => node !== undefined && (propertyOf(node) === 'env' || node.name === 'env')

/** 함수가 돌려주는 식 */
function returned(fn: Node): Node[] {
  if (fn.body.type !== 'BlockStatement') return [fn.body]
  const found: Node[] = []
  walk(fn.body, (n) => {
    if (isFunction(n)) return false
    if (n.type === 'ReturnStatement' && n.argument) found.push(n.argument)
    return undefined
  })
  return found
}

/** supabase.from('posts') */
function isTable(node: Node): boolean {
  return isCall(node) && propertyOf(node.callee) === 'from' && !NOT_TABLES.test(node.callee.object.name ?? '') && propertyOf(node.callee.object) !== 'storage'
}
