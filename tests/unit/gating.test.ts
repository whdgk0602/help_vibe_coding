import { describe, expect, test } from 'vitest'
import { checkEntries } from '../../src/core/rules/entries'
import { load } from '../helpers/code'

const run = (files: Record<string, string>) => {
  const { modules, unparsed } = load(files)
  return checkEntries(modules, unparsed)
}
const statuses = (files: Record<string, string>) => run(files).map((f) => f.status)
const DELETE = `await admin.from('posts').delete().eq('id', id);`
const GET = `const { data: { user }, error } = await supabase.auth.getUser();`
const route = (body: string, extra: Record<string, string> = {}, head = '') => ({
  'app/api/a/route.ts': `import { admin } from '@/lib/admin'; ${head} export async function POST(req) { ${body} }`,
  'lib/admin.ts': 'export const admin = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!)', ...extra,
})
const post = (body: string, extra?: Record<string, string>, head?: string) => statuses(route(body, extra, head))

describe('확인해도 막지 않으면 통과가 아니다', () => {
  test.each([
    ['한 갈래에서만 확인', `if (action === 'list') { ${GET} if (!user) return; } ${DELETE}`],
    ['기록만 함', `${GET} console.log(user?.id); ${DELETE}`],
    ['없으면 null로 넣음', `${GET} await admin.from('a').insert({ user_id: user?.id ?? null })`],
    ['성공했을 때 다른 일만 함', `${GET} if (user) { console.log('hi') } ${DELETE}`],
    ['오류를 삼킴', `try { ${GET} if (!user) throw new Error() } catch (e) { console.error(e) } ${DELETE}`],
    ['조건이 뒤집힘', `${GET} if (user) return; ${DELETE}`],
    ['실패한 갈래에서 실행', `${GET} if (user) { return } else { ${DELETE} }`],
    ['다른 조건과 함께여야 막힘', `${GET} if (!user && strict) return; ${DELETE}`],
    ['비교 결과를 쓰지 않음', `const ok = req.headers.get('a') === process.env.CRON_SECRET; console.log(ok); ${DELETE}`],
    ['비밀 값이 없으면 통과시킴', `const h = req.headers.get('a'); if (process.env.CRON_SECRET && h !== process.env.CRON_SECRET) return; ${DELETE}`],
    ['비밀 값과 상관없는 비교', `const ai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY }); const out = await ai.run(); if (out.text !== prompt) return; ${DELETE}`],
    ['반복문 안에서만 확인', `for (const x of xs) { ${GET} if (!user) return } ${DELETE}`],
    ['user로 찾은 결과만 확인', `${GET} const row = await find(user?.id); if (!row) return; ${DELETE}`],
  ])('%s', (_, body) => expect(post(body)).toEqual(['needs_review']))

  test('도우미 함수의 다른 값만 쓰거나, 도우미가 다른 이유로만 멈춤', () => {
    const helper = (body: string) => ({ 'lib/ctx.ts': `export async function ctx() { ${body} }` })
    const head = `import { ctx } from '@/lib/ctx';`
    expect(post(`const { client } = await ctx(); ${DELETE}`, helper(`${GET} return { client: 1, user }`), head)).toEqual(['needs_review'])
    expect(post(`await ctx(); ${DELETE}`, helper(`if (!process.env.URL) throw new Error(); ${GET} return user`), head)).toEqual(['needs_review'])
    expect(post(`const { user } = await ctx(); if (!user) return; ${DELETE}`, helper(`${GET} return { client: 1, user }`), head)).toEqual(['passed'])
    expect(post(`const r = await ctx(); if (r.error) return r.error; ${DELETE}`, helper(`${GET} if (!user) return { error: 'x' }; return { user }`), head)).toEqual(['passed'])
    expect(post(`const r = await ctx(); if ('x') {} ${DELETE}`, helper(`${GET} if (!user) return { error: 'x' }; return { user }`), head)).toEqual(['needs_review'])
  })

  describe('결과를 글자나 판별 함수로 구분하는 도우미', () => {
    const helper = { 'lib/ctx.ts': `const fail = (message) => ({ status: 'error', message });
      export async function ctx() { ${GET} if (offline) return { kind: 'failed' }; if (!user) return { kind: 'signed-out' }; return { kind: 'ok', user } }
      export async function authorize() { ${GET} if (!user) return fail('x'); return { client: 1, user } }
      export const isCtx = (value) => 'client' in value; export const isError = (value) => 'status' in value; export const isAny = (value) => 'message' in value || 'client' in value
      export function mustHave(value) { if (!value) throw new Error() } export function look(value) { if (!value) console.log(value) }` }
    const using = (body: string) => post(`${body} ${DELETE}`, helper, `import { ctx, authorize, isCtx, isError, isAny, mustHave, look } from '@/lib/ctx';`)
    test.each([`const r = await ctx(); if (r.kind !== 'ok') return;`, 'const c = await authorize(); if (!isCtx(c)) return c;', 'const c = await authorize(); if (isError(c)) return c;', `${GET} mustHave(user);`])('막음: %s', (body) =>
      expect(using(body)).toEqual(['passed']))
    test.each([`const r = await ctx(); if (r.kind === 'failed') return;`, `const r = await ctx(); if (r.kind !== 'signed-out') return;`, 'const c = await authorize(); if (!isAny(c)) return c;', `${GET} look(user);`])('막지 않음: %s', (body) =>
      expect(using(body)).toEqual(['needs_review']))
  })

  test('확인은 있지만 막는지 알 수 없다고 구분해 알린다', () =>
    expect(run(route(`${GET} console.log(user); ${DELETE}`))[0]!.title).toBe('POST의 로그인 확인이 막아 주는지 알 수 없습니다'))
})

describe('막는 확인은 인정한다', () => {
  test.each([
    ['오류나 회원 없음', `${GET} if (error || !user) return new Response(null); ${DELETE}`],
    ['성공한 갈래에서 실행', `${GET} if (user) { ${DELETE} }`],
    ['&&로 실행', `${GET} user && (await admin.from('a').delete())`],
    ['null과 비교', `${GET} if (user === null) throw new Error(); ${DELETE}`],
    ['권한까지 비교', `${GET} if (user?.role !== 'admin') return; ${DELETE}`],
    ['물음표 없이 속성을 읽음', `${GET} await admin.from('a').insert({ user_id: user.id })`],
    ['redirect', `${GET} if (!user) redirect('/login'); ${DELETE}`],
    ['|| 로 멈춤', `${GET} user || redirect('/login'); ${DELETE}`],
    ['try 안에서 모두 처리', `try { ${GET} if (!user) return; ${DELETE} } catch { return }`],
    ['catch에서도 끝냄', `let user; try { const { data } = await supabase.auth.getUser(); user = data.user } catch { return } if (!user) return; ${DELETE}`],
    ['결과를 모아 둔 변수', `${GET} const isAdmin = user?.role === 'admin'; if (!isAdmin) return; ${DELETE}`],
    ['비밀 값이 없으면 막음', `const s = process.env.CRON_SECRET; if (!s || req.headers.get('a') !== \`Bearer \${s}\`) return; ${DELETE}`],
    ['동시에 요청', `const [{ data: { user } }, b] = await Promise.all([supabase.auth.getUser(), req.json()]); if (!user) return; ${DELETE}`],
    ['먼저 선언하고 나중에 부르는 함수', `const run = async () => { ${DELETE} }; ${GET} if (!user) return; await run()`],
    ['확인에 쓰는 함수', `${GET} if (!(await isAdmin(user))) return; ${DELETE}`],
    ['갈래마다 확인', `if (a) { ${GET} if (!user) return } else { const { data } = await supabase.auth.getUser(); if (!data.user) return } ${DELETE}`],
  ])('%s', (_, body) => expect(post(body)).toEqual(['passed']))

  test('React cache로 감싼 확인 함수', () =>
    expect(post(`const user = await me(); if (!user) return; ${DELETE}`, { 'lib/me.ts': `export const me = cache(async () => { ${GET} return user })` }, `import { me } from '@/lib/me';`)).toEqual(['passed']))

  test('next-auth로 감싼 핸들러', () => {
    const wrapped = (body: string) => statuses({ 'app/a/route.ts': `import { auth } from '@/auth'; export const POST = auth(async (req) => { ${body} await db.from('a').insert({}) })` })
    expect(wrapped('if (!req.auth) return;')).toEqual(['passed'])
    expect(wrapped('')).toEqual(['needs_review'])
  })

  test.each([
    [`import { verifyWebhook } from '@clerk/nextjs/webhooks'`, 'const e = await verifyWebhook(req);'], [`import { verifyToken } from '@clerk/backend'`, 'await verifyToken(t, {});'],
  ])('%s', (head, body) => {
    expect(post(`try { ${body} ${DELETE} } catch { return }`, {}, `${head};`)).toEqual(['passed'])
    expect(post(`try { ${body} } catch { } ${DELETE}`, {}, `${head};`)).toEqual(['needs_review'])
  })
})

describe('데이터를 바꾸는 여러 방식을 찾는다', () => {
  test.each([
    ['타입 단언', `await (supabase.from('p') as any).insert({})`],
    ['변수에 담은 타입 단언', `const q = supabase.from('p') as any; await q.insert({})`],
    ['테이블을 돌려주는 함수', `const posts = () => supabase.from('posts'); await posts().delete()`],
    ['환경 변수를 풀어서 꺼냄', `const { SUPABASE_SERVICE_ROLE_KEY } = process.env; const c = createClient(url, SUPABASE_SERVICE_ROLE_KEY); return c.from('a').select()`],
    ['이름으로 꺼냄', `const c = createClient(url, requireEnv('SUPABASE_SERVICE_ROLE_KEY')); return c.from('a').select()`],
    ['REST로 직접 요청', `await fetch(url + '/rest/v1/a', { method: 'DELETE', headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY } })`],
  ])('%s', (_, body) => expect(statuses({ 'app/a/route.ts': `export async function GET() { ${body} }` })).toEqual(['needs_review']))

  test('다시 내보낸 진입점과 module.exports', () => {
    expect(statuses({ 'app/a/route.ts': `export * from '@/lib/h'`, 'lib/h.ts': `export async function POST() { ${DELETE} }` })).toEqual(['needs_review'])
    expect(statuses({ 'pages/api/a.js': `async function h() { ${DELETE} } module.exports = h` })).toEqual(['needs_review'])
  })

  test('서로 부르는 함수를 여러 진입점에서 써도 놓치지 않는다', () => {
    const ids = run({
      'app/a.ts': `'use server'\nimport { x, y } from '@/lib/xy'; export async function b() { await x() } export async function c() { await y() }`,
      'lib/xy.ts': `export async function x() { await y(); ${DELETE} } export async function y() { await x() }`,
    }).map((f) => f.id.split('#')[1])
    expect(ids).toEqual(['b', 'c'])
  })

  test('한 파일에 이름이 같은 서버 함수가 있어도 따로 알린다', () => {
    const ids = run({ 'app/a.tsx': `export function A() { async function save() { 'use server'; ${DELETE} } return save }\nexport function B() { async function save() { 'use server'; ${DELETE} } return save }` }).map((f) => f.id)
    expect(new Set(ids).size).toBe(2)
  })
})

describe('따라갈 수 없는 코드는 판정 불가', () => {
  test.each([
    ['ZIP에 없는 파일', `import { removeAll } from '@/services/posts'`], ['상대 경로', `import { removeAll } from './posts'`], ['설정에 없는 별칭', `import { removeAll } from '@lib/posts'`],
  ])('%s', (_, head) => expect(statuses({ 'package.json': '{"dependencies":{"next":"1","@scope/ok":"1"}}', 'app/a/route.ts': `${head}; export async function POST() { await removeAll() }` })).toEqual(['inconclusive']))

  test('설치된 패키지나 그림 파일은 문제없음', () =>
    expect(statuses({ 'package.json': '{"dependencies":{"@scope/ok":"1"}}', 'app/a/route.ts': `import a from '@scope/ok/x'; import logo from './logo.svg'; import { z } from 'zod'; export async function POST() { a(logo); z() }` })).toEqual(['passed']))

  test('라우터 도구에 맡긴 진입점', () =>
    expect(statuses({ 'app/[[...r]]/route.ts': `import { handle } from 'hono/vercel'; import { app } from '@/server'; export const DELETE = handle(app)`, 'server.ts': `export const app = new Hono(); app.delete('/a', async () => { ${DELETE} })` })).toEqual(['inconclusive']))
})

test('함수를 여러 번 부르는 코드가 깊어져도 빨리 끝난다', () => {
  const levels = Array.from({ length: 40 }, (_, i) => `async function f${i}() { await f${i + 1}(); await f${i + 1}() }`).join('\n')
  const started = performance.now()
  expect(statuses({ 'app/a/route.ts': `${levels}\nasync function f40() { ${DELETE} }\nexport async function POST() { await f0() }` })).toEqual(['needs_review'])
  expect(performance.now() - started).toBeLessThan(2000)
})
