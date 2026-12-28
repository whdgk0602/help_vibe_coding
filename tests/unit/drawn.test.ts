import { describe, expect, test } from 'vitest'
import { checkSecrets } from '../../src/core/rules/secrets'
import { load, SECRET } from '../helpers/code'

/** 기대 결과는 Next.js 16.5.3으로 빌드하고 띄워서 받은 HTML에서 키를 찾은 결과다. */
const check = (files: Record<string, string>) => {
  const loaded = load(files)
  const findings = checkSecrets(loaded.files, loaded.modules)
  expect(JSON.stringify(findings)).not.toContain(SECRET.slice(12, 30))
  return findings
}
const statuses = (files: Record<string, string>) => check(files).map((f) => f.status)

const K = 'process.env.MY_KEY'
const BASE = {
  'package.json': '{"name":"app","dependencies":{"next":"16.0.0","react":"19.0.0","some-ui":"1.0.0"}}',
  '.env.local': `MY_KEY=${SECRET}`,
}
const REACT = `import { useState, useEffect, useMemo, useRef, useReducer, useCallback, useSyncExternalStore, createContext, useContext, Component } from 'react'`
/** 서버 화면이 그리는 "use client" 컴포넌트 */
const client = (jsx: string, pre = '', head = '', more: Record<string, string> = {}) => ({
  ...BASE, 'app/page.tsx': `import C from './c'\nexport default function P() { return <C/> }`,
  'app/c.tsx': `'use client'\n${REACT}\n${head}\nexport default function C() { ${pre}\n return <main>${jsx}</main> }`, ...more,
})
const pages = (code: string, name = 'a', more: Record<string, string> = {}) => ({ ...BASE, [`pages/${name}.tsx`]: code, ...more })
const shown = `export function Shown() { return <p>{${K}}</p> }`

describe('처음 그린 화면에 들어간다 → 확인됨', () => {
  test.each([
    ['글자', client(`<p>{${K}}</p>`)], ['태그의 속성', client(`<div data-k={${K}}/>`)],
    ['page 자체가 use client', { ...BASE, 'app/page.tsx': `'use client'\nexport default function P() { return <p>{${K}}</p> }` }],
    ['파일 맨 위의 변수', client('<p>{K}</p>', '', `const K = ${K}`)],
    ['다른 파일의 상수', client('<p>{cfg.key}</p>', '', `import { cfg } from './cfg'`, { 'app/cfg.ts': `export const cfg = { url: 'u', key: ${K} }` })],
    ['useState', client('<p>{v}</p>', `const [v] = useState(${K});`)],
    ['useState에 넘긴 함수', client('<input value={v} onChange={(e) => set(e.target.value)}/>', `const [v, set] = useState(() => ${K});`)],
    ['React.useState', client('<p>{v}</p>', `const [v] = React.useState(${K});`, `import * as React from 'react'`)],
    ['useMemo', client('<p>{v}</p>', `const v = useMemo(() => 'Bearer ' + ${K}, []);`)],
    ['useRef', client('<p>{r.current}</p>', `const r = useRef(${K});`)],
    ['useReducer', client('<p>{s.k}</p>', `const [s] = useReducer((x) => x, { k: ${K} });`)],
    ['같은 파일의 컴포넌트', client(`<Child k={${K}}/>`, '', 'function Child({ k }) { return <b>{k}</b> }')],
    ['다른 파일의 컴포넌트', client(`<Show k={${K}}/>`, '', `import { Show } from './show'`, { 'app/show.tsx': 'export function Show({ k }) { return <b title={k}/> }' })],
    ['다른 use client 파일의 컴포넌트', client(`<Show k={${K}}/>`, '', `import { Show } from './show'`, { 'app/show.tsx': `'use client'\nexport function Show({ k }) { return <b title={k}/> }` })],
    ['표시가 없는 공용 컴포넌트', client('<Shown/>', '', `import { Shown } from './shown'`, { 'app/shown.tsx': shown })],
    ['링크 주소', client('<a href={`/x?key=${' + K + '}`}>x</a>')],
    ['script', client(`<script dangerouslySetInnerHTML={{ __html: 'K=' + JSON.stringify(${K}) }}/>`)],
    ['||', client(`<input defaultValue={process.env.NEXT_PUBLIC_NOPE || ${K}}/>`)],
    ['직접 만든 훅', client('<p>{k}</p>', 'const k = useKey();', `function useKey() { return ${K} }`)],
    ['구조 분해', client('<p>{MY_KEY}</p>', 'const { MY_KEY } = process.env;')],
    ['hidden', client(`<div hidden><p>{${K}}</p></div>`)],
    ['dynamic', client('<D/>', '', `import dynamic from 'next/dynamic'\nconst D = dynamic(() => import('./shown').then((m) => m.Shown))`, { 'app/shown.tsx': shown })],
    ['서버일 때만 표시', client(`<p>{typeof window === 'undefined' ? ${K} : ''}</p>`)],
    ['배열', client(`{[${K}].map((k) => <li key="a">{k}</li>)}`)],
    ['처음부터 열림', client(`{open && <p>{${K}}</p>}`, 'const [open] = useState(true);')],
    ['변수에 담은 JSX', client('{box}', `const box = <p>{${K}}</p>;`)],
    ['컨텍스트 안의 글자', client(`<Ctx.Provider value="a"><p>{${K}}</p></Ctx.Provider>`, '', 'const Ctx = createContext(null)')],
    ['열린 창', client(`<Modal open><p>{${K}}</p></Modal>`, '', 'function Modal({ open = false, children }) { if (!open) return null; return <div>{children}</div> }')],
    ['pages 글자', pages(`export default function P() { return <p>{${K}}</p> }`)],
    ['pages 속성', pages(`export default function P() { return <div data-k={${K}}/> }`)],
    ['pages가 그리는 컴포넌트', pages(`import { Shown } from '../ui/shown'\nexport default function P() { return <Shown/> }`, 'a', { 'ui/shown.tsx': shown })],
    ['pages useState', pages(`import { useState } from 'react'\nexport default function P() { const [k] = useState(${K}); return <p>{k}</p> }`)],
    ['next/head', pages(`import Head from 'next/head'\nexport default function P() { return <Head><meta name="k" content={${K}}/></Head> }`)],
    ['getInitialProps', pages(`export default function P() { return <p/> }\nP.getInitialProps = async () => ({ k: ${K} })`)],
    ['_app', pages(`export default function A({ Component, pageProps }) { return <div data-k={${K}}><Component {...pageProps}/></div> }`, '_app')],
    ['_document', pages(`import { Html, Main } from 'next/document'\nexport default function D() { return <Html><body data-k={${K}}><Main/></body></Html> }`, '_document')],
    ['데이터 함수가 있는 화면', pages(`export async function getStaticProps() { return { props: { t: 'x' } } }\nexport default function P({ t }) { return <p title={t}>{${K}}</p> }`)],
  ])('%s', (_, files) => expect(statuses(files)).toEqual(['confirmed']))

  test('브라우저에서는 비어 있어도 HTML에 들어가는 이유를 설명한다', () => {
    const [finding, ...others] = check(client(`<p>{${K}}</p>`))
    expect(others).toEqual([])
    expect(finding).toMatchObject({ ruleId: 'secrets/exposed', location: { file: 'app/c.tsx', line: 5 } })
    expect(finding!.impact).toContain('브라우저 화면도 서버가 먼저 그려서')
    expect(finding!.impact).toContain('app/page.tsx → app/c.tsx')
    expect(finding!.fix!.guidance).toContain('화면에서 이 값을 지우고')
    expect(finding!.fix!.guidance).toContain('이전 키를 폐기하세요')
  })
})

describe('처음 그린 화면에 들어가지 않는다 → 알리지 않는다', () => {
  test.each([
    ['누를 때', client(`<button onClick={() => fetch('/x', { headers: { a: ${K} } })}>x</button>`)],
    ['useEffect', client('<p>{v}</p>', `const [v, set] = useState(''); useEffect(() => { set(${K}) }, []);`)],
    ['useCallback', client('<button onClick={go}>x</button>', `const go = useCallback(() => ${K}, []);`)],
    ['ref', client(`<p ref={(el) => { if (el) el.title = ${K} }}/>`)],
    ['켜진 뒤에만 표시', client(`{m && <p>{${K}}</p>}`, 'const [m, set] = useState(false); useEffect(() => { set(true) }, []);')],
    ['서버에서는 꺼짐', client(`{m && <p>{${K}}</p>}`, 'const m = useSyncExternalStore(() => () => {}, () => true, () => false);')],
    ['먼저 return null', client(`<p>{${K}}</p>`, 'const [open] = useState(false); if (!open) return null;')],
    ['다른 탭', client(`{tab === 'b' ? <p>{${K}}</p> : <i/>}`, `const [tab] = useState('a');`)],
    ['switch의 다른 탭', client('{body()}', `const [tab] = useState('a'); const body = () => { switch (tab) { case 'a': return <i/>; case 'b': return <p>{${K}}</p> } };`)],
    ['ssr: false', client('<D/>', '', `import dynamic from 'next/dynamic'\nconst D = dynamic(() => import('./shown').then((m) => m.Shown), { ssr: false })`, { 'app/shown.tsx': shown })],
    ['브라우저일 때만 표시', client(`<p>{typeof window !== 'undefined' ? ${K} : ''}</p>`)],
    ['받은 쪽이 표시하지 않음', client(`<Quiet k={${K}}/>`, '', 'function Quiet() { return <i/> }')],
    ['key', client(`<p key={${K}}/>`)],
    ['켜짐만 표시', client(`<p>{${K} ? 'on' : 'off'}</p>`)], ['disabled', client(`<button disabled={!${K}}>x</button>`)],
    ['함수에 넘기기만 함', client('<p>{typeof db}</p>', `const db = createClient('u', ${K});`, `import { createClient } from '@supabase/supabase-js'`)],
    ['error 화면', { ...BASE, 'app/page.tsx': 'export default function P() { return <p/> }', 'app/error.tsx': `'use client'\nexport default function E() { return <p>{${K}}</p> }` }],
    ['그리지 않는 컴포넌트', { ...client('<p/>'), 'app/lone.tsx': `'use client'\nexport default function Lone() { return <p>{${K}}</p> }` }],
    ['닫힌 창', client(`<Modal open={open}><p>{${K}}</p></Modal>`, 'const [open] = useState(false);', 'function Modal({ open, children }) { if (!open) return null; return <div>{children}</div> }')],
    ['기본값이 닫힘', client(`<Modal><p>{${K}}</p></Modal>`, '', 'function Modal({ open = false, children }) { return open ? <div>{children}</div> : null }')],
    ['꺼 둔 기능', client(`{SHOW && <p>{${K}}</p>}`, '', 'const SHOW = false')],
    ['pages 누를 때', pages(`export default function P() { return <button onClick={() => fetch('/x', { headers: { a: ${K} } })}>x</button> }`)],
    ['pages useEffect', pages(`import { useEffect, useState } from 'react'\nexport default function P() { const [k, set] = useState(''); useEffect(() => { set(${K}) }, []); return <p>{k}</p> }`)],
    ['페이지 데이터에 결과만', pages(`const call = async (k) => k.length\nexport async function getStaticProps() { return { props: { n: await call(${K}) } } }\nexport default function P({ n }) { return <p>{n}</p> }`)],
    ['pages API', pages(`export default function h(q, r) { r.json({ n: ${K}.length }) }`, 'api/a')],
  ])('%s', (_, files) => expect(statuses(files)).toEqual(['passed']))
})

describe('확실하지 않으면 확인 필요', () => {
  test('useSearchParams를 쓰는 화면', () =>
    expect(statuses(client('<Suspense><In/></Suspense>', '', `import { Suspense } from 'react'\nimport { useSearchParams } from 'next/navigation'\nfunction In() { useSearchParams(); return <p>{${K}}</p> }`))).toEqual(['needs_review']))
  test('외부 패키지의 컴포넌트와 그 안의 글자', () => {
    for (const jsx of [`<Dialog k={${K}}/>`, `<Dialog><p>{${K}}</p></Dialog>`, `<Dialog.Content><p>{${K}}</p></Dialog.Content>`]) expect(statuses(client(jsx, '', `import { Dialog } from 'some-ui'`))).toEqual(['needs_review'])
  })
  test('개발할 때만 표시', () => expect(statuses(client(`{process.env.NODE_ENV === 'development' && <p>{${K}}</p>}`))).toEqual(['needs_review']))
  test('값을 모르면 이름을 본다', () => expect(check(client('<p>{process.env.SUPABASE_SERVICE_ROLE_KEY}</p>')).map((f) => [f.status, f.ruleId])).toEqual([['needs_review', 'secrets/public-name']]))
})

test('바뀌는 변수의 처음 값으로 숨기지 않는다', () => {
  for (const pre of ['let n = 0; for (const x of list) n++;', 'let n = 0; if (list.length) n = 1;', 'let n = 0; list.forEach(() => { n += 1 });']) expect(statuses(client(`{n > 0 && <p>{${K}}</p>}`, pre))).toEqual(['confirmed'])
  expect(statuses(client(`{on && <p>{${K}}</p>}`, '', 'let on = false\nexport const start = () => { on = true }'))).toEqual(['confirmed'])
})

test('서버 화면과 브라우저 화면이 같은 컴포넌트를 그려도 알림은 하나다', () => {
  const files = client('<Shown/>', '', `import { Shown } from './shown'`, { 'app/shown.tsx': shown })
  expect(statuses({ ...files, 'app/b/page.tsx': `import { Shown } from '../shown'\nexport default () => <Shown/>` })).toEqual(['confirmed'])
})

test('next.config가 브라우저로 보내는 키는 한 번만 알린다', () => {
  const found = check({ ...client(`<p>{${K}}</p>`), 'next.config.js': `module.exports = { env: { MY_KEY: process.env.MY_KEY } }` })
  expect(found.map((f) => [f.status, f.location?.file])).toEqual([['confirmed', 'next.config.js']])
})

test('다른 앱의 next.config 때문에 건너뛰지 않는다', () => {
  const app = (name: string) => ({ [`apps/${name}/package.json`]: `{"name":"${name}"}`, [`apps/${name}/.env`]: `MY_KEY=${SECRET}`, [`apps/${name}/app/page.tsx`]: `'use client'\nexport default () => <p>{${K}}</p>` })
  const found = check({ ...app('a'), ...app('b'), 'apps/a/next.config.js': `module.exports = { env: { MY_KEY: process.env.MY_KEY } }` })
  expect(found.map((f) => f.location?.file).sort()).toEqual(['apps/a/next.config.js', 'apps/b/app/page.tsx'])
})

test('서로 그리는 브라우저 화면이 많아도 빨리 끝난다', () => {
  expect(statuses(client(`<Tree k={${K}}/>`, '', 'function Tree({ k, kids }) { return <ul><Leaf k={k}/>{kids.map((x) => <Tree k={k} kids={x}><Tree k={k}/></Tree>)}</ul> }\nfunction Leaf({ k }) { return <li>{k}<Tree k={k}/></li> }'))).toEqual(['confirmed'])
  const files: Record<string, string> = client(`<M0 a={${K}} b={{}}/>`, '', `import { M0 } from './m0'`)
  for (let i = 0; i < 150; i++) files[`app/m${i}.tsx`] = `import { M${(i + 1) % 150} as A } from './m${(i + 1) % 150}'\nimport { M${(i * 7) % 150} as B } from './m${(i * 7) % 150}'\nexport function M${i}({ a, b, children }) { return <><A a={a} b={{ b, x: a }}><B a={b} b={a}/>{children}</A><A a={b} b={b}/></> }`
  const loaded = load(files)
  const started = performance.now()
  checkSecrets(loaded.files, loaded.modules)
  expect(performance.now() - started).toBeLessThan(3000)
})
