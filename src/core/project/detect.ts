import type { SourceFile } from '../archive/read'
import type { SqlFile } from '../rls/migrate'

export interface ProjectInfo {
  name: string
  migrations: SqlFile[]
  /** 점검하지 않은 마이그레이션 폴더 */
  otherMigrationDirs: string[]
}

/** 지원하지 않는 프로젝트면 null */
export function detectProject(files: SourceFile[]): ProjectInfo | null {
  const apps = files.filter(({ path }) => /(^|\/)package\.json$/.test(path)).flatMap(({ path, content }) => {
    const manifest = parseObject(content)
    const uses = [manifest?.dependencies, manifest?.devDependencies].some((list) => isObject(list) && 'next' in list)
    return uses ? [{ folder: folderOf(path), name: manifest?.name }] : []
  })

  const byDir = new Map<string, SqlFile[]>()
  for (const file of files) {
    if (!/(^|\/)supabase\/migrations\/[^/]+\.sql$/i.test(file.path)) continue
    const dir = folderOf(file.path)
    byDir.set(dir, [...(byDir.get(dir) ?? []), { path: file.path, content: file.content }])
  }
  if (apps.length === 0 && byDir.size === 0) return null

  const nearest = (dir: string) => Math.min(...apps.map((app) => distance(ownerOf(dir), app.folder)))
  const dirs = [...byDir.keys()].sort((a, b) =>
    (apps.length > 0 ? nearest(a) - nearest(b) : 0) || byDir.get(b)!.length - byDir.get(a)!.length || (a < b ? -1 : 1))
  const chosen = dirs[0]
  const app = chosen === undefined ? apps[0] : apps.toSorted((a, b) => distance(ownerOf(chosen), a.folder) - distance(ownerOf(chosen), b.folder))[0]
  const folder = app?.folder || (chosen === undefined ? '' : ownerOf(chosen))
  return {
    name: (typeof app?.name === 'string' && app.name) || folder.split('/').pop() || '내 프로젝트',
    migrations: chosen === undefined ? [] : byDir.get(chosen)!,
    otherMigrationDirs: dirs.slice(1),
  }
}

export const folderOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), 0))
const ownerOf = (dir: string) => folderOf(folderOf(dir))

function distance(a: string, b: string): number {
  const [x, y] = [a, b].map((path) => path.split('/').filter(Boolean)) as [string[], string[]]
  let common = 0
  while (common < x.length && x[common] === y[common]) common++
  return x.length + y.length - 2 * common
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** 주석과 끝의 쉼표가 있는 JSON도 읽는다. 읽지 못하면 undefined */
export function parseObject(text: string): Record<string, unknown> | undefined {
  const plain = text.replace(/^\uFEFF/, '')
    .replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, string?: string) => string ?? '')
    .replace(/("(?:[^"\\]|\\.)*")|,(?=\s*[}\]])/g, (_, string?: string) => string ?? '')
  try {
    const value: unknown = JSON.parse(plain)
    return isObject(value) ? value : undefined
  } catch {
    return undefined
  }
}
