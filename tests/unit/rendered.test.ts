import { describe, expect, test } from 'vitest'
import { checkSecrets } from '../../src/core/rules/secrets'
import { jwt, load, PUBLISHABLE, SECRET } from '../helpers/code'

/** 기대 결과는 Next.js 16.5.3으로 실제로 빌드해 HTML에서 키를 찾은 결과다. */
const check = (files: Record<string, string>) => {
  const loaded = load(files)
  const findings = checkSecrets(loaded.files, loaded.modules)
  expect(JSON.stringify(findings)).not.toContain(SECRET.slice(12, 30))
  return findings
}
const summary = (files: Record<string, string>) => check(files).map((f) => [f.status, f.ruleId, f.location && `${f.location.file}:${f.location.line}`])
const statuses = (files: Record<string, string>) => check(files).map((f) => f.status)

const K = 'process.env.MY_KEY'
const BASE = {
  'package.json': '{"name":"app","dependencies":{"next":"16.0.0","react":"19.0.0","some-ui":"1.0.0"}}',
  '.env.local': `MY_KEY=${SECRET}`,
  'ui/c.tsx': `'use client'\nexport default function C({ k, children }) { return <button onClick={() => use(k)}>{children}</button> }\nexport const Named = C\nexport function Ignore() { return <i/> }`,
  'ui/index.ts': `export { default as Card } from './c'`,
}
const page = (jsx: string, head = '', pre = '') => ({ ...BASE, 'app/page.tsx': `import C, { Named, Ignore } from '../ui/c'\n${head}\nexport default async function P() { ${pre}\n return <main>${jsx}</main> }` })

describe('화면 데이터에 들어간다 → 확인됨', () => {
  test.each([
    ['속성', page(`<C k={${K}}/>`)],
    ['객체', page(`<C k={{ url: 'u', key: ${K} }}/>`)],
    ['파일 맨 위의 객체', page('<C k={cfg}/>', `const cfg = { url: 'u', key: ${K} }`)],
    ['펼친 속성', page('<C {...cfg}/>', `const cfg = { k: ${K} }`)],
    ['다른 파일의 상수', { ...page('<C k={cfg}/>', `import { cfg } from '../lib'`), 'lib.ts': `export const cfg = { url: 'u', key: ${K}! }` }],
    ['서버 컴포넌트를 거침', page(`<Mid token={${K}}/>`, 'function Mid({ token }) { return <C k={token}/> }')],
    ['다른 파일의 서버 컴포넌트', { ...page(`<Mid token={${K}}/>`, `import { Mid } from '../mid'`), 'mid.tsx': `import C from './ui/c'\nexport function Mid(props) { return <C k={props.token}/> }` }],
    ['함수가 돌려준 값', page('<C k={cfg.key}/>', `async function load() { return { key: ${K} } }`, 'const cfg = await load();')],
    ['자식', page(`<C>{${K}}</C>`)],
    ['글자', page(`<p>{${K}}</p>`)],
    ['HTML 태그의 속성', page(`<div data-key={${K}}/>`)],
    ['함수 안의 변수', page('<C k={k}/>', '', `const k = ${K};`)],
    ['템플릿', page(`<C k={\`Bearer \${${K}}\`}/>`)],
    ['이어 붙인 글자', page(`<C k={'Bearer ' + ${K}}/>`)],
    ['구조 분해', page('<C k={MY_KEY}/>', '', 'const { MY_KEY } = process.env;')],
    ['layout', { ...BASE, 'app/layout.tsx': `import C from '../ui/c'\nexport default function L({ children }) { return <C k={{ key: ${K} }}>{children}</C> }` }],
    ['dynamic', page(`<D k={${K}}/>`, `import dynamic from 'next/dynamic'\nconst D = dynamic(() => import('../ui/c'))`)],
    ['dynamic의 이름 있는 내보내기', page(`<D k={${K}}/>`, `import dynamic from 'next/dynamic'\nconst D = dynamic(() => import('../ui/c').then((m) => m.Named))`)],
    ['받는 화면이 쓰지 않음', page(`<Ignore k={${K}}/>`)],
    ['script', page(`<script dangerouslySetInnerHTML={{ __html: 'window.K=' + JSON.stringify(${K}) }}/>`)],
    ['서버 액션의 bind', { ...page(`<form action={act.bind(null, ${K})}/>`, `import { act } from './act'`), 'app/act.ts': `'use server'\nexport async function act(k) { return 1 }` }],
    ['없을 때 쓰는 값', page(`<C k={process.env.NOPE ?? ${K}}/>`)],
    ['createElement', page(`{createElement(C, { k: ${K} })}`, `import { createElement } from 'react'`)],
    ['이름 있는 내보내기', page(`<Named k={${K}}/>`)],
    ['index를 거침', page(`<Card k={${K}}/>`, `import { Card } from '../ui'`)],
    ['이름공간', page(`<UI.Card k={${K}}/>`, `import * as UI from '../ui'`)],
    ['map', page(`{[${K}].map((k) => <C key="1" k={k}/>)}`)],
    ['조건부', page(`<C k={Date.now() > 0 && ${K}}/>`)],
    ['함수에 넘긴 값', page(`<C k={wrap(${K})}/>`, 'const wrap = (k) => ({ headers: { apikey: k } })')],
    ['그리는 함수', page('{header()}', `const header = () => <C k={${K}}/>`)],
    ['컴포넌트가 글자를 돌려줌', page('<Key/>', `const Key = () => ${K}`)],
    ['getStaticProps', { ...BASE, 'pages/a.tsx': `export async function getStaticProps() { return { props: { k: ${K} } } }\nexport default function P() { return null }` }],
    ['getServerSideProps', { ...BASE, 'pages/a.tsx': `export const getServerSideProps = async () => { const k = ${K}; return { props: { k } } }\nexport default function P() { return null }` }],
    ['metadata', page('<p/>', `export const metadata = { other: { k: ${K} } }`)],
    ['generateMetadata', page('<p/>', `export async function generateMetadata() { return { other: { k: ${K} } } }`)],
  ])('%s', (_, files) => expect(statuses(files)).toEqual(['confirmed']))

  test('코드에 적은 키는 한 번만 알린다', () => {
    for (const attribute of [`k="${SECRET}"`, `k={'${SECRET}'}`]) expect(summary(page(`<C ${attribute}/>`))).toEqual([['confirmed', 'secrets/exposed', 'app/page.tsx:4']])
  })
  test('읽는 줄을 알리고, 거쳐 간 파일을 보여준다', () => {
    const [finding, ...others] = check({ ...page('<C k={cfg}/><Named k={cfg}/>', `import { cfg } from '../lib'`), 'app/b/page.tsx': `import { cfg } from '../../lib'\nimport C from '../../ui/c'\nexport default () => <C k={cfg}/>`, 'lib.ts': `\nexport const cfg = { key: ${K} }` })
    expect(others).toEqual([])
    expect(finding).toMatchObject({ status: 'confirmed', ruleId: 'secrets/exposed', location: { file: 'lib.ts', line: 2 } })
    expect(finding!.impact).toContain('HTML')
    expect(finding!.impact).toContain('MY_KEY')
    expect(finding!.impact).toContain('app/page.tsx → ui/c.tsx')
    expect(finding!.fix!.guidance).toContain('서버에서')
    expect(finding!.fix!.guidance).toContain('이전 키를 폐기하세요')
  })
})

describe('화면 데이터에 들어가지 않는다 → 알리지 않는다', () => {
  test.each([
    ['서버 컴포넌트가 서버에서만 씀', page(`<Mid token={${K}}/>`, 'async function Mid({ token }) { await load(token); return <p>ok</p> }')],
    ['Boolean', page(`<C k={Boolean(${K})}/>`)], ['!!', page(`<C k={!!${K}}/>`)],
    ['참인지만 봄', page(`<C k={${K} ? 'on' : 'off'}/>`)], ['&&', page(`<C k={${K} && 'on'}/>`)],
    ['비교', page(`<C k={${K} === 'x'}/>`)], ['길이', page(`<C k={${K}.length}/>`)],
    ['다른 속성만 넘김', page('<C k={cfg.url}/>', `const cfg = { url: 'u', key: ${K} }`)],
    ['나머지를 빼고 넘김', page('<C k={url}/>', `const { url, ...hidden } = { url: 'u', key: ${K} }`)],
    ['배열의 다른 칸', page('<C k={rows}/>', '', `const [key, rows] = [${K}, 1];`)],
    ['키로 불러온 결과', page('<C k={data}/>', `import { createClient } from '@supabase/supabase-js'`, `const { data } = await createClient('u', ${K}).from('a').select();`)],
    ['프로젝트 함수가 키로 불러온 결과', page('<C k={rows}/>', 'const load = (k) => fetch("/a", { headers: { k } })', `const rows = await load(${K});`)],
    ['서버 액션이 바깥의 키를 씀', page('<form action={act}/>', '', `const k = ${K}; async function act() { 'use server'; use(k) }`)],
    ['페이지 데이터에 결과만 넣음', { ...BASE, 'pages/a.tsx': `export async function getStaticProps() { return { props: { n: ${K}.length } } }\nexport default function P() { return null }` }],
    ['매개변수가 바깥 이름을 가림', page('<Mid k="a"/>', `const k = ${K}\nfunction Mid({ k }) { return <C k={k}/> }`)],
    ['이어지지 않는 컴포넌트', { ...page('<p/>'), 'unused.tsx': `import C from './ui/c'\nexport const Unused = () => <C k={${K}}/>` }],
    ['API', { ...BASE, 'app/api/route.ts': `export async function GET() { return load(${K}) }` }],
    ['공개용 키', { ...page(`<C k={${K}}/>`), '.env.local': `MY_KEY=${PUBLISHABLE}` }], ['anon 키', { ...page(`<C k={${K}}/>`), '.env.local': `MY_KEY=${jwt('anon')}` }],
    ['NEXT_PUBLIC_ 변수', page('<C k={process.env.NEXT_PUBLIC_URL}/>')],
    ['값을 모르는 평범한 변수', page('<C k={process.env.REGION}/>')],
  ])('%s', (_, files) => expect(statuses(files)).toEqual(['passed']))
})

describe('확실하지 않으면 확인 필요', () => {
  test('값이 없으면 이름을 본다', () => {
    const files = page('<C k={process.env.SUPABASE_SERVICE_ROLE_KEY}/>')
    expect(summary(files)).toEqual([['needs_review', 'secrets/public-name', 'app/page.tsx:4']])
    expect(check(files)[0]!.impact).toContain('SUPABASE_SERVICE_ROLE_KEY')
  })
  test('외부 패키지의 컴포넌트', () => {
    expect(statuses(page(`<Ext k={${K}}/>`, `import { Ext } from 'some-ui'`))).toEqual(['needs_review'])
    expect(statuses(page(`<Link href={${K}}/>`, `import Link from 'next/link'`))).toEqual(['confirmed'])
  })
  test('개발할 때나 브라우저에서만 실행되는 코드', () => {
    expect(statuses(page(`<C k={process.env.NODE_ENV === 'development' ? ${K} : ''}/>`))).toEqual(['needs_review'])
    expect(statuses(page('<p/>', '', `if (process.env.NODE_ENV === 'development') return <C k={${K}}/>;`))).toEqual(['needs_review'])
    expect(statuses(page(`<C k={${K}}/>`, '', `if (process.env.NODE_ENV === 'production') return null;`))).toEqual(['needs_review'])
  })
  test('확실한 화면이 하나라도 있으면 확인됨', () =>
    expect(statuses(page(`{process.env.NODE_ENV === 'development' && <C k={k}/>}<C k={k}/>`, `const k = ${K}`))).toEqual(['confirmed']))
})

test('다른 앱의 .env는 읽지 않는다', () => {
  const app = (name: string) => ({ [`apps/${name}/package.json`]: `{"name":"${name}"}`, [`apps/${name}/app/page.tsx`]: `import C from '../c'\nexport default () => <C k={${K}}/>`, [`apps/${name}/c.tsx`]: `'use client'\nexport default () => null` })
  expect(summary({ ...app('a'), ...app('b'), 'apps/b/.env': `MY_KEY=${SECRET}` })).toEqual([['confirmed', 'secrets/exposed', 'apps/b/app/page.tsx:2']])
})

test('서로 그리는 컴포넌트에서 멈추지 않는다', () => {
  expect(statuses(page(`<Tree k={${K}} n={[1]}/>`, 'function Tree({ k, n }) { return <ul>{n.map((x) => <Tree k={k} n={x}/>)}<Leaf k={k}/></ul> }\nfunction Leaf({ k }) { return <Tree k={k} n={[k]}/> }'))).toEqual(['passed'])
  expect(statuses(page('<Tree d={{ k: K }}/>', `const K = ${K}\nfunction Tree({ d }) { return <><C k={d.k}/><Tree d={{ k: d.k, d }}/></> }`))).toEqual(['confirmed'])
  expect(statuses(page('<C k={a}/>', 'const a = b, b = a'))).toEqual(['passed'])
})

test('컴포넌트가 많이 얽혀도 빨리 끝난다', () => {
  const files: Record<string, string> = { ...page(`<M0 a={${K}} b={{}}/>`, `import { M0 } from '../m0'`) }
  for (let i = 0; i < 150; i++) files[`m${i}.tsx`] = `import { M${(i + 1) % 150} as A } from './m${(i + 1) % 150}'\nimport { M${(i * 7) % 150} as B } from './m${(i * 7) % 150}'\nexport function M${i}({ a, b }) { return <><A a={a} b={{ b, x: a }}/><B a={b} b={a}/><A a={b} b={b}/></> }`
  const loaded = load(files)
  const started = performance.now()
  checkSecrets(loaded.files, loaded.modules)
  expect(performance.now() - started).toBeLessThan(3000)
})
