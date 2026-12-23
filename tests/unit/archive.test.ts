import { strToU8, zipSync, type Zippable } from 'fflate'
import { describe, expect, test } from 'vitest'
import { LIMITS, readArchive } from '../../src/core/archive/read'

const zip = (entries: Record<string, string | Uint8Array>) =>
  zipSync(Object.fromEntries(Object.entries(entries).map(([name, data]) => [name, typeof data === 'string' ? strToU8(data) : data])) as Zippable)
const paths = (data: Uint8Array) => readArchive(data).files.map((f) => f.path)
const kindOf = (data: Uint8Array, limits = LIMITS) => {
  try {
    readArchive(data, limits)
  } catch (error) {
    return (error as { kind?: string }).kind
  }
  return undefined
}
/** 중앙 디렉터리의 항목마다 한 번씩 부른다. */
const patch = (data: Uint8Array, change: (view: DataView, at: number) => void) => {
  const view = new DataView(data.buffer, data.byteOffset, data.length)
  for (let i = 0; i < data.length - 46; i++) if (view.getUint32(i, true) === 0x02014b50) change(view, i)
  return data
}

describe('읽을 파일을 고른다', () => {
  test('코드, SQL, 환경 변수 파일을 읽는다', () => {
    const { files } = readArchive(zip({ 'src/a.ts': 'const a = "가"', '문서/나.sql': 'select 1', '.env.local': 'A=1', 'app/[...slug]/route.ts': '' }))
    expect(files).toEqual([
      { path: 'src/a.ts', content: 'const a = "가"' }, { path: '문서/나.sql', content: 'select 1' },
      { path: '.env.local', content: 'A=1' }, { path: 'app/[...slug]/route.ts', content: '' },
    ])
  })

  test('설치된 패키지, 빌드 결과, 그림은 읽지 않는다', () =>
    expect(paths(zip({
      'node_modules/x.js': '', 'web/node_modules/x/a.js': '', '.git/a.js': '', '.next/a.js': '', 'dist/a.js': '', 'web/build/a.js': '',
      'web/package.json': '{}', '.vercel/a.js': '', '.open-next/a.js': '', 'a.png': '', '__MACOSX/a.ts': '', 'src/._a.ts': '', 'a.ts': '',
    }))).toEqual(['web/package.json', 'a.ts']))

  test('앱의 맨 위에 있지 않은 build, out, coverage 폴더는 빌드 결과가 아니므로 읽는다', () =>
    expect(paths(zip({ 'app/build/route.ts': '', 'src/app/out/route.ts': '', 'lib/coverage/actions.ts': '' }))).toHaveLength(3))

  test('건너뛴 빌드 폴더를 알린다', () =>
    expect(readArchive(zip({ 'x/package.json': '{}', 'x/dist/a.js': '', 'x/dist/b.js': '', 'x/dist/c.css': '' })).excluded).toEqual(['x/dist']))

  test('역슬래시로 구분한 Windows ZIP도 읽는다', () =>
    expect(paths(zip({ 'src\\a.ts': '' }))).toEqual(['src/a.ts']))

  test('특별한 이름이 객체를 바꾸지 않는다', () => {
    expect(paths(zip({ 'x/__proto__/a.ts': '' }))).toEqual(['x/__proto__/a.ts'])
    expect(({} as Record<string, unknown>)['a.ts']).toBeUndefined()
  })
})

describe('읽지 못한 코드를 알린다', () => {
  test('너무 크거나 글자를 알 수 없는 코드', () =>
    expect(readArchive(zip({ 'big.ts': 'x'.repeat(3 * 1024 ** 2), 'bad.ts': new Uint8Array([0xb0, 0xa1]), 'ok.ts': '' })))
      .toEqual({ files: [{ path: 'ok.ts', content: '' }], skipped: ['big.ts', 'bad.ts'], excluded: [] }))

  test('SQL은 크거나 다른 인코딩이어도 건너뛰지 않는다', () => {
    const utf16 = new Uint8Array([0xff, 0xfe, ...new Uint8Array(new Uint16Array([...'select 1'].map((c) => c.charCodeAt(0))).buffer)])
    const cp949 = new Uint8Array([...strToU8('-- '), 0xb0, 0xa1, ...strToU8('\nselect 2')])
    const { files, skipped } = readArchive(zip({ '1.sql': utf16, '2.sql': cp949, '3.sql': '-- '.repeat(1024 ** 2) }))
    expect(skipped).toEqual([])
    expect(files.map((f) => f.content.slice(-8))).toEqual(['select 1', 'select 2', ' -- -- -- '.slice(-8)])
  })
})

describe('위험한 ZIP을 거부한다', () => {
  test.each(['../a.sql', '/a.sql', 'C:\\a.sql', 'a\\..\\b.sql', 'a/../../b.ts', 'c:/a.png'])('경로 %s', (name) =>
    expect(kindOf(zip({ [name]: '', 'a.ts': '' }))).toBe('unsafe-path'))

  test('ZIP이 아니거나 잘린 파일', () => {
    expect(kindOf(strToU8('hello'))).toBe('not-zip')
    expect(kindOf(new Uint8Array())).toBe('not-zip')
    const whole = zip({ 'a.ts': 'abc'.repeat(100), 'b.ts': 'x' })
    expect(kindOf(whole.slice(0, -30))).toBe('not-zip')
    expect(kindOf(whole.slice(40))).toBe('not-zip')
  })

  test('목록에서 파일 수를 줄여 적은 ZIP', () => {
    const data = zip({ 'a.ts': '', 'b.ts': '' })
    const view = new DataView(data.buffer)
    view.setUint16(data.length - 22 + 10, 1, true)
    expect(kindOf(data)).toBe('not-zip')
  })

  test('내용이 손상된 파일', () => {
    const data = zip({ 'a.ts': Array.from({ length: 500 }, (_, i) => i * 7919).join() })
    data.fill(0xff, 60, 200)
    expect(kindOf(data)).toBe('not-zip')
  })

  test('크기를 속여도 실제로 푼 양으로 막는다', () => {
    const lying = patch(zip({ 'a.sql': new Uint8Array(30e6) }), (view, at) => view.setUint32(at + 24, 10, true))
    expect(kindOf(lying, { ...LIMITS, unpacked: 5e6 })).toBe('too-large')
    expect(kindOf(patch(zip({ 'a.sql': 'select 1' }), (view, at) => view.setUint32(at + 24, 2, true)))).toBe('not-zip')
  })

  test('작은 파일 여럿이 합쳐서 한도를 넘음', () =>
    expect(kindOf(zip({ 'a.ts': 'x'.repeat(600), 'b.ts': 'x'.repeat(600) }), { ...LIMITS, unpacked: 1000 })).toBe('too-large'))

  test('압축된 크기와 파일 수', () => {
    expect(kindOf(zip({ 'a.ts': '' }), { ...LIMITS, compressed: 10 })).toBe('too-large')
    const many = Object.fromEntries(Array.from({ length: 5001 }, (_, i) => [`node_modules/${i}.js`, '']))
    expect(kindOf(zip(many))).toBe('too-many')
  })

  test('암호가 걸림', () =>
    expect(kindOf(patch(zip({ 'a.ts': 'x' }), (view, at) => view.setUint16(at + 8, view.getUint16(at + 8, true) | 1, true)))).toBe('encrypted'))
})
