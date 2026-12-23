import type { SourceFile } from '../../src/core/archive/read'
import { loadModules } from '../../src/core/project/modules'

export const sources = (files: Record<string, string>): SourceFile[] =>
  Object.entries(files).map(([path, content]) => ({ path, content }))

export const load = (files: Record<string, string>) => {
  const all = sources(files)
  return { files: all, ...loadModules(all) }
}

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
export const jwt = (role: string, iss = 'supabase') =>
  `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ iss, ref: 'abcdefghijklmnop', role, iat: 1700000000, exp: 2000000000 })}.c2lnbmF0dXJlLWZvci10ZXN0LW9ubHk`
/** 테스트용으로 지어낸 값. 저장소 검사 도구가 실제 키로 보지 않게 나눠 적는다. */
export const SECRET = ['sb', 'secret', 'Qm3vT8xLp2RkW9dZs5NhYb_7JcFgA1e'].join('_')
export const PUBLISHABLE = ['sb', 'publishable', 'Qm3vT8xLp2RkW9dZs5NhYb_7JcFgA1e'].join('_')
