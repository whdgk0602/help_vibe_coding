import { describe, expect, test } from 'vitest'
import { checkEntries } from '../../src/core/rules/entries'
import { load, SECRET } from '../helpers/code'

const check = (files: Record<string, string>) => {
  const { modules, unparsed } = load(files)
  const findings = checkEntries(modules, unparsed)
  for (const f of findings) expect(['needs_review', 'passed', 'inconclusive']).toContain(f.status)
  return findings
}
const summary = (files: Record<string, string>) => check(files).map((f) => `${f.status} ${f.id.replace('entry/no-auth:', '')}`)
const route = (body: string, extra: Record<string, string> = {}) => ({ 'app/api/a/route.ts': `export async function POST(req) { ${body} }`, ...extra })
const FLAGGED = ['needs_review app/api/a/route.ts#POST']
const PASSED = ['passed entry/no-auth']
const WRITE = `await supabase.from('posts').insert({ a: 1 });`
const USER = `const { data: { user } } = await supabase.auth.getUser(); if (!user) return new Response(null, { status: 401 });`

describe('진입점을 찾는다', () => {
  test.each([
    ['src/app/a/route.js', `export const PUT = async () => { ${WRITE} }`, 'src/app/a/route.js#PUT'],
    ['apps/web/app/a/route.ts', `async function h() { ${WRITE} } export { h as DELETE }`, 'apps/web/app/a/route.ts#DELETE'],
    ['pages/api/a.ts', `export default async function handler(req, res) { ${WRITE} }`, 'pages/api/a.ts#default'],
    ['src/pages/api/a/[id].ts', `const handler = async () => { ${WRITE} }; export default handler`, 'src/pages/api/a/[id].ts#default'],
    ['lib/actions.ts', `'use server'\nexport async function save() { ${WRITE} } async function inner() { ${WRITE} }`, 'lib/actions.ts#save'],
    ['app/page.tsx', `export default function P() { async function save() { 'use server'; ${WRITE} } return <form action={save} /> }`, 'app/page.tsx#save'],
  ])('%s', (path, code, id) => expect(summary({ [path]: code })).toEqual([`needs_review ${id}`]))

  test('진입점이 아닌 코드', () => {
    expect(summary({ 'lib/a.ts': `export async function POST() { ${WRITE} }`, 'app/route.test.ts': '' })).toEqual([])
    expect(summary({ 'app/a/route.ts': `export async function GET() { return Response.json({}) }` })).toEqual(PASSED)
  })

  test('파일과 줄, 안내를 담는다', () => {
    const [finding] = check({ 'app/a/route.ts': `import x from 'x'\n\nexport async function POST() {\n  ${WRITE} }` })
    expect(finding).toMatchObject({ severity: 'medium', location: { file: 'app/a/route.ts', line: 3 } })
    expect(finding!.impact).toContain('RLS가 올바르면 막힐 수 있습니다')
    expect(finding!.evidence).toEqual([{ kind: 'code', excerpt: `await supabase.from('posts').insert({ a: 1 }); }` }])
  })

  test('근거에 적힌 비밀 키를 가린다', () =>
    expect(check(route(`await createClient(url, '${SECRET}').from('a').select()`))[0]!.evidence)
      .toEqual([{ kind: 'code', excerpt: `export async function POST(req) { await createClient(url, 'sb_secret_…').from('a').select() }` }]))
})

describe('위험한 동작', () => {
  test.each([
    `await db.from('a').update({}).eq('id', 1)`, `await db.from('a').upsert({})`, `await db.from('a').select().eq('id', 1); await db.from('a').delete()`, `await db.rpc('f')`,
    `await db.schema('x').from('a').insert({})`,
  ])('%s', (code) => expect(summary(route(code))).toEqual(FLAGGED))

  test.each([
    `map.delete(1); set.add(2); await db.from('a').select()`, `Array.from(x).insert(1); Buffer.from('a').update()`, `await supabase.auth.signInWithPassword({})`,
    `await supabase.auth.signOut()`, `await supabase.auth.exchangeCodeForSession(code)`,
  ])('아님: %s', (code) => expect(summary(route(code))).toEqual(PASSED))

  test('관리자 클라이언트는 읽기만 해도 알리고, 유일한 방어라고 안내한다', () => {
    const admin = { 'lib/admin.ts': `export const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!); export function make() { return createClient(url, process.env.SUPABASE_SECRET_KEY!) }` }
    for (const code of [`await admin.from('a').select()`, `const c = make(); await c.from('a').select()`, `await admin.auth.admin.listUsers()`]) {
      const [finding] = check({ 'app/api/a/route.ts': `import { admin, make } from '@/lib/admin'; export async function GET() { ${code}; make }`, ...admin })
      expect(finding).toMatchObject({ status: 'needs_review' })
      expect(finding!.impact).toContain('RLS를 우회하므로 이 확인이 유일한 방어입니다')
    }
  })

  test('관리자 클라이언트를 만들어 넘기기만 해도 알린다', () => {
    const files = (body: string) => route(`${body} await publish({ store: createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY) })`)
    expect(summary(files(''))).toEqual(FLAGGED)
    expect(summary(files(USER))).toEqual(PASSED)
    expect(summary(route('return Response.json({ ready: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) })'))).toEqual(PASSED)
  })

  test('호출하는 프로젝트 함수를 따라간다', () => {
    const files = (body: string) => ({
      'app/api/a/route.ts': `import { save } from '@/lib/a'; import * as posts from '@/lib/b'; import { service } from '@/lib/c'; export async function POST() { ${body}; [save, posts, service] }`,
      'lib/a.ts': `import { deep } from './b'; export const save = async () => { await deep() }`,
      'lib/b.ts': `export async function deep() { ${WRITE} }`, 'lib/c.ts': `export const service = { async add() { ${WRITE} }, async get() {} }`,
    })
    for (const body of ['await save()', 'await posts.deep()', 'await service.add()']) expect(summary(files(body))).toEqual(FLAGGED)
    expect(summary(files('await service.get()'))).toEqual(PASSED)
  })

  describe('클래스', () => {
    const service = {
      'lib/base.ts': `export class Base { async me() { const { data } = await supabase.auth.getUser(); if (!data.user) throw new Error(); return data.user } }`,
      'lib/notes.ts': `import { Base } from './base'; export class Notes extends Base { constructor(private db) { super() }
        async list() { return this.db.from('a').select() } async add() { ${WRITE} } async addMine() { await this.me(); await this.add() } static async wipe() { ${WRITE} } }
        export const notes = new Notes(client); let cached; export function getNotes() { cached ??= new Notes(client); return cached }
        const make = (c) => { return new Notes(c) }; class Missing extends Error {} export function getStore() { const env = read(); if (!env) throw new Missing(); return make(env) }`,
    }
    const using = (body: string) => summary({ 'app/api/a/route.ts': `import { Notes, notes, getNotes, getStore } from '@/lib/notes'; export async function POST() { ${body} }`, ...service })
    test.each(['await notes.add()', 'const n = new Notes(client); await n.add()', 'await getNotes().add()', 'await getStore().add()', 'const n = getNotes(); await n.add()', 'await Notes.wipe()'])('부른 메서드를 본다: %s', (body) =>
      expect(using(body)).toEqual(FLAGGED))
    test.each(['await notes.list()', 'await notes.addMine()', 'await notes.me(); await notes.add()', 'new Notes(client)'])('부르지 않은 메서드는 보지 않는다: %s', (body) => expect(using(body)).toEqual(PASSED))
  })

  test('여러 줄에 걸친 호출은 테이블이 적힌 줄을 보여준다', () =>
    expect(check(route(`const { error } = await db\n.from('a')\n.insert({})`))[0]!.evidence).toEqual([{ kind: 'code', excerpt: `.insert({}) }` }]))

  test('서로 부르는 함수에서 멈추지 않는다', () =>
    expect(summary({ 'app/api/a/route.ts': `function a() { b() } async function b() { a(); ${WRITE} } export async function POST() { a() }` })).toEqual(FLAGGED))
})

describe('인증 확인으로 인정한다', () => {
  test.each([
    ['getUser', USER],
    ['getClaims', `const { data } = await supabase.auth.getClaims(); if (!data?.claims) throw new Error()`],
    ['값으로 사용', `const { data } = await supabase.auth.getUser(); const id = data.user.id`],
    ['getServerSession', `const session = await getServerSession(authOptions); if (!session) return`],
    ['방금 로그인함', `const { data, error } = await supabase.auth.signInWithPassword({}); if (error) return`],
    ['cron 비밀 값', `if (req.headers.get('authorization') !== \`Bearer \${process.env.CRON_SECRET}\`) return new Response(null)`],
    ['cron 비밀 값을 변수로', `const h = req.headers.get('authorization'); const s = process.env.CRON_SECRET; if (h !== s) return`],
    ['Stripe 웹훅', `const event = stripe.webhooks.constructEvent(body, sig, secret); if (event.type === 'a') {}`],
    ['서명 비교', `const mac = createHmac('sha256', s).update(body).digest('hex'); if (!timingSafeEqual(mac, sig)) return`],
  ])('%s', (_, code) => expect(summary(route(`${code}; ${WRITE}`))).toEqual(PASSED))

  test.each([`import { auth } from '@clerk/nextjs/server'`, `import { auth } from '@/auth'`])('%s', (line) =>
    expect(summary({ 'app/api/a/route.ts': `${line}; export async function POST() { const { userId } = await auth(); if (!userId) return; ${WRITE} }` })).toEqual(PASSED))

  test('직접 만든 함수 안의 확인', () => {
    const files = (helper: string, call: string) => ({
      'app/api/a/route.ts': `import { requireUser } from '@/lib/auth'; export async function POST() { ${call}; ${WRITE} }`,
      'lib/auth.ts': `export async function requireUser() { const { data } = await supabase.auth.getUser(); ${helper} }`,
    })
    expect(summary(files(`if (!data.user) redirect('/login'); return data.user`, 'await requireUser()'))).toEqual(PASSED)
    expect(summary(files(`return data.user`, 'const user = await requireUser(); if (!user) return'))).toEqual(PASSED)
    expect(summary(files(`return data.user`, 'await requireUser()'))).toEqual(FLAGGED)
    expect(summary({ ...files('', 'if (!(await requireUser())) return'), 'lib/auth.ts': 'export const requireUser = async () => (await supabase.auth.getUser()).data.user' })).toEqual(PASSED)
  })

  test('핸들러를 감싸는 함수', () => {
    const guard = { 'lib/with.ts': `export const withAuth = (h) => async (req) => { ${USER} return h(req, user) }; export const withLog = (h) => async (req) => { log(); return h(req) }` }
    const wrapped = (name: string) => ({ 'app/api/a/route.ts': `import { ${name} } from '@/lib/with'; async function handler() { ${WRITE} } export const POST = ${name}(handler)`, ...guard })
    expect(summary(wrapped('withAuth'))).toEqual(PASSED)
    expect(summary(wrapped('withLog'))).toEqual(FLAGGED)
  })

  test('동작을 이어 붙이는 방식의 서버 함수', () =>
    expect(summary({
      'app/actions.ts': `'use server'\nimport { client } from '@/lib/safe'; export const save = client.schema(s).action(async () => { ${WRITE} })`,
      'lib/safe.ts': `export const client = createSafeActionClient().use(async ({ next }) => { const { data } = await supabase.auth.getUser(); if (!data.user) throw new Error(); return next() })`,
    })).toEqual(PASSED))
})

describe('인정하지 않는다', () => {
  test.each([
    ['동작 뒤에 확인', `${WRITE} ${USER}`],
    ['결과를 쓰지 않음', `await supabase.auth.getUser(); ${WRITE}`],
    ['변수에 넣고 쓰지 않음', `const { data } = await supabase.auth.getUser(); ${WRITE}`],
    ['환경 변수가 있는지만 확인', `if (process.env.API_SECRET === undefined) return; if (!process.env.API_KEY) return; ${WRITE}`],
  ])('%s', (_, code) => expect(summary(route(code))).toEqual(FLAGGED))

  test('getSession만 쓰면 바꾸라고 안내한다', () => {
    const [finding] = check(route(`const { data: { session } } = await supabase.auth.getSession(); if (!session) return; ${WRITE}`))
    expect(finding).toMatchObject({ status: 'needs_review' })
    expect(finding!.fix!.guidance).toContain('getClaims()')
    expect(finding!.impact).toContain('getSession()')
  })

  test('proxy에서만 확인하면 낮은 심각도로 남긴다', () => {
    const proxy = (config = '') => route(WRITE, { 'proxy.ts': `export async function proxy(req) { ${USER} } ${config}` })
    const [finding] = check(proxy())
    expect(finding).toMatchObject({ status: 'needs_review', severity: 'low' })
    expect(finding!.fix!.guidance).toContain('진입점 안에서도 확인하세요')
    expect(check(proxy(`export const config = { matcher: ['/((?!api|_next/static).*)'] }`))[0]).toMatchObject({ severity: 'medium' })
  })
})

test('따라가던 파일을 읽지 못하면 판정 불가', () =>
  expect(summary({ 'app/api/a/route.ts': `import { save } from './save'; export async function POST() { await save() }`, 'app/api/a/save.ts': 'const = ;' }))
    .toEqual(['inconclusive app/api/a/route.ts#POST']))

test('읽지 못한 파일을 만나기 전에 확인을 마쳤으면 문제없음', () =>
  expect(summary({ 'app/api/a/route.ts': `import { save } from './save'; export async function POST() { ${USER} await save() }`, 'app/api/a/save.ts': 'const = ;' })).toEqual(PASSED))
