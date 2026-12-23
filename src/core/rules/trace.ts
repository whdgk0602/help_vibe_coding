import { children, type Module, nameOf, type Node, walk } from '../project/modules'
import { hasSecret } from './secrets'

export interface TraceEvent {
  /** client: Supabase 클라이언트를 만듦. auth: 로그인이나 서명 확인. session: getSession()만 확인. unknown: 읽지 못한 파일로 이어짐 */
  kind: 'client' | 'auth' | 'session' | 'read' | 'write' | 'unknown'
  module: Module
  node: Node
  /** 확인에 실패하면 스스로 멈추는지 */
  enforced?: boolean
}

export interface Trace {
  /** 실행 순서대로 */
  events: TraceEvent[]
  /** RLS를 우회하는 클라이언트를 쓰는지 */
  admin: boolean
}

export interface Binding {
  module: Module
  node: Node
}

const WRITES = /^(insert|update|upsert|delete)$/
const NOT_TABLES = /^(Array|Buffer|Object|Observable|\w+Array)$/
const ADMIN_KEY = /SERVICE_ROLE|SERVICE_KEY|SUPABASE_(?!JWT)\w*SECRET/
const SECRET_NAME = /^(?!NEXT_PUBLIC_)\w*(SECRET|TOKEN|KEY|PASSWORD)/
const STOPS = /^(redirect|permanentRedirect|notFound|unauthorized|forbidden|protect)$/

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

  trace({ module, node }: Binding): Trace {
    const known = this.done.get(node)
    if (known) return known
    const result: Trace = { events: [], admin: false }
    // 서로 부르는 함수에서 멈추도록 먼저 넣어 둔다.
    this.done.set(node, result)
    new Unit(this, module, node, result).run()
    return result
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
      if (inner && inner !== '*' && ref.resolved) return this.exported(ref.resolved, inner, seen)
    }
    for (const ref of module.imports) {
      const found = ref.reexports?.get('*') === '*' && ref.resolved ? this.exported(ref.resolved, name, seen) : undefined
      if (found) return found
    }
    return undefined
  }

  /** 파일이 직접 내보내는 이름 */
  exportNames(module: Module): string[] {
    return (module.ast.body as Node[]).flatMap((statement) => {
      if (statement.type === 'ExportDefaultDeclaration') return ['default']
      if (statement.type !== 'ExportNamedDeclaration' || statement.exportKind === 'type') return []
      const { declaration } = statement
      const declared = !declaration ? [] : declaration.type === 'VariableDeclaration' ? (declaration.declarations as Node[]).flatMap((d) => namesIn(d.id))
        : declaration.type === 'FunctionDeclaration' ? [declaration.id.name] : []
      return [...declared, ...(statement.specifiers as Node[]).filter((s) => s.exportKind !== 'type').map((s) => nameOf(s.exported))]
    })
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

/** 함수 하나 또는 값 하나 */
class Unit {
  private readonly locals = new Map<string, Node | undefined>()
  private readonly enforces: boolean

  constructor(private readonly tracer: Tracer, private readonly module: Module, private readonly root: Node, private readonly result: Trace) {
    walk(root, (node) => {
      if (isFunction(node)) for (const name of (node.params as Node[]).flatMap(namesIn)) this.locals.set(name, undefined)
      if (/^(Function|Class)Declaration$/.test(node.type) && node.id && node !== root) this.locals.set(node.id.name, undefined)
      if (node.type === 'VariableDeclarator') for (const name of namesIn(node.id)) this.locals.set(name, node.init ?? undefined)
    })
    this.enforces = contains(root, (n) => n.type === 'ThrowStatement' || (isCall(n) && STOPS.test(propertyOf(n.callee) ?? n.callee.name ?? '')))
  }

  run() {
    this.visit(this.root, [])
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

  private add(kind: TraceEvent['kind'], node: Node) {
    this.result.events.push({ kind, node, module: this.module, enforced: this.enforces })
  }

  private visit(node: Node, parents: Node[]) {
    const inside = [...parents, node]
    if (isCall(node) || node.type === 'NewExpression') return this.visitCall(node, parents)
    if (isReference(node, parents.at(-1)) || node.type === 'JSXIdentifier') {
      const parent = parents.at(-1)
      this.follow(node.name, parent && isMember(parent) && parent.object === node ? propertyOf(parent) : undefined, node, parents, false)
      return
    }
    if (node.type === 'BinaryExpression' && /^[!=]==?$/.test(node.operator) && this.comparesSecret(node)) this.add('auth', node)
    if (isMember(node) && ADMIN_KEY.test(propertyOf(node) ?? '')) this.result.admin = true
    if (/^(StringLiteral|TemplateElement)$/.test(node.type) && hasSecret(this.module.content.slice(node.start, node.end))) this.result.admin = true
    for (const child of children(node)) this.visit(child, inside)
  }

  /** 인자 → 부르는 함수 → 그 함수가 받은 콜백 순서로 본다. */
  private visitCall(node: Node, parents: Node[]) {
    const inside = [...parents, node]
    const { callee } = node
    const args = node.arguments as Node[]
    const isCallback = (arg: Node) => isFunction(arg) || (arg.type === 'Identifier' && this.isProjectFunction(arg.name))
    const property = propertyOf(callee)
    if (callee.type !== 'Identifier' && !(isMember(callee) && callee.object.type === 'Identifier')) this.visit(callee, inside)
    for (const arg of args) if (!isCallback(arg)) this.visit(arg, inside)

    const kind = this.classify(node, callee, property)
    const type = isMember(callee) && property !== undefined ? this.classOf(callee.object) : undefined
    const method = type && this.tracer.methodOf(type, property!)
    if (method) {
      if (callee.object.type === 'Identifier') this.follow(callee.object.name, undefined, callee.object, [...inside, callee], false)
      this.include(method, node, parents, true)
    } else if (callee.type === 'Identifier') this.follow(callee.name, undefined, node, parents, true)
    else if (isMember(callee) && callee.object.type === 'Identifier') this.follow(callee.object.name, property, node, parents, true)
    if ((kind === 'auth' || kind === 'session') ? property === 'protect' || this.isUsed(node, parents) : kind) this.add(kind!, node)

    for (const arg of args) {
      if (!isCallback(arg)) continue
      if (isFunction(arg)) this.visit(arg, inside)
      else this.follow(arg.name, undefined, arg, inside, true)
    }
  }

  private isProjectFunction(name: string): boolean {
    if (this.locals.has(name)) return false
    const found = this.tracer.resolve(this.module, name)
    return found === 'unknown' || (found !== undefined && isFunction(found.node))
  }

  /** 이름이 프로젝트 안의 함수나 값이면 따라간다. */
  private follow(name: string, property: string | undefined, node: Node, parents: Node[], called: boolean) {
    if (this.locals.has(name)) return
    const found = this.tracer.resolve(this.module, name, property)
    if (!found) return
    if (found === 'unknown') return this.add('unknown', node)
    // 부르지 않은 함수나, 함수를 모아 둔 객체는 실행되지 않는다.
    if (!called && (isFunction(found.node) || isClass(found.node) || found.node.type === 'ObjectExpression')) return
    if (!isClass(found.node)) return this.include(found, node, parents, called)
    // 객체를 만들 때는 생성자와 속성의 초깃값만 실행된다.
    for (const member of found.node.body.body as Node[]) {
      const run = member.type === 'ClassMethod' && member.kind === 'constructor' ? member : member.type === 'ClassProperty' && member.value && !isFunction(member.value) ? member.value : undefined
      if (run) this.include({ module: found.module, node: run }, node, parents, true)
    }
  }

  /** 따라간 코드에서 일어나는 일을 이 자리에 넣는다. */
  private include(found: Binding, node: Node, parents: Node[], called: boolean) {
    const { events, admin } = this.tracer.trace(found)
    this.result.admin ||= admin
    const used = !called || this.isUsed(node, parents)
    for (const event of [...events]) {
      if ((event.kind === 'auth' || event.kind === 'session') && !event.enforced && !used) continue
      this.result.events.push({ ...event, enforced: event.enforced || this.enforces })
    }
  }

  private classify(node: Node, callee: Node, property: string | undefined): TraceEvent['kind'] | undefined {
    if (callee.type === 'Identifier') {
      const { name } = callee
      const source = this.module.imported.get(name)?.ref.source ?? ''
      if (/^create(Server|Admin)?Client$/.test(name)) return 'client'
      if (/^(getServerSession|constructEvent|timingSafeEqual|jwtVerify)$/.test(name)) return 'auth'
      if (/^(auth|currentUser|getAuth)$/.test(name) && /clerk|next-auth|(^|\/)auth(\.\w+)?$/.test(source)) return 'auth'
      if (name === 'getToken' && source.startsWith('next-auth')) return 'auth'
      return undefined
    }
    if (!property) return undefined
    const owner = propertyOf(callee.object) ?? callee.object.name
    if (/^(getUser|getClaims|signInWithPassword|signInWithIdToken|verifyOtp|exchangeCodeForSession)$/.test(property) && owner === 'auth') return 'auth'
    if (property === 'getSession' && owner === 'auth') return 'session'
    if (property === 'getSession' && owner === 'api') return 'auth'
    if (property === 'protect' && owner === 'auth') return 'auth'
    if (/^(constructEvent|constructEventAsync|timingSafeEqual)$/.test(property)) return 'auth'
    if (property === 'verify' && (/^jwt|jsonwebtoken$/i.test(String(owner)) || this.module.imports.some((i) => /^(svix|standardwebhooks)/.test(i.source)))) return 'auth'
    if (owner === 'admin' && isMember(callee.object) && propertyOf(callee.object.object) === 'auth') {
      this.result.admin = true
      return 'read'
    }
    if (property === 'rpc') return 'write'
    if (isTable(node)) return 'read'
    return WRITES.test(property) && this.startsFromTable(callee.object) ? 'write' : undefined
  }

  private startsFromTable(node: Node | undefined, depth = 0): boolean {
    for (let at = node; at;) {
      if (isTable(at)) return true
      if (isCall(at)) at = at.callee
      else if (isMember(at)) at = at.object
      else if (at.type === 'AwaitExpression') at = at.argument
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
    const isSecretValue = (node: Node, depth = 0): boolean => contains(node, (n) =>
      (isMember(n) && SECRET_NAME.test(propertyOf(n) ?? '') && propertyOf(n.object) === 'env')
      || (isCall(n) && (n.callee.name ?? propertyOf(n.callee)) === 'createHmac')
      || (n.type === 'Identifier' && depth < 3 && this.locals.get(n.name) !== undefined && !contains(this.locals.get(n.name)!, (m) => m === n)
        && isSecretValue(this.locals.get(n.name)!, depth + 1)))
    const isFixed = (node: Node) => /Literal$/.test(node.type) && !(node.type === 'TemplateLiteral' && node.expressions.length > 0)
      || (node.type === 'Identifier' && node.name === 'undefined') || node.type === 'UnaryExpression'
    return !isFixed(left) && !isFixed(right) && isSecretValue(left) !== isSecretValue(right)
  }
}

/** supabase.from('posts') */
function isTable(node: Node): boolean {
  return isCall(node) && propertyOf(node.callee) === 'from' && !NOT_TABLES.test(node.callee.object.name ?? '') && propertyOf(node.callee.object) !== 'storage'
}
