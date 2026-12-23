import { readArchive } from './archive/read'
import { AnalyzeError } from './errors'
import { detectProject } from './project/detect'
import { loadModules } from './project/modules'
import type { SqlFile } from './rls/migrate'
import type { Finding } from './rls/types'
import { checkEntries } from './rules/entries'
import { checkSecrets, maskSecrets } from './rules/secrets'

export { AnalyzeError }

/** DB 점검에 필요한 것. 코드 분석이 끝나지 않아도 쓸 수 있다. */
export interface ProjectSummary {
  name: string
  /** 비밀 키를 가린 SQL */
  migrations: SqlFile[]
  /** 점검하지 않은 것 */
  notes: string[]
}

export interface Analysis extends ProjectSummary {
  findings: Finding[]
}

const SHOWN = 10

/** ZIP을 풀고 코드를 점검한다. 올린 코드는 읽기만 하고 실행하지 않는다. */
export function analyze(data: Uint8Array, onProgress?: (step: 'read' | 'code') => void, onProject?: (project: ProjectSummary) => void): Analysis {
  onProgress?.('read')
  const { files, skipped, excluded } = readArchive(data)
  const project = detectProject(files)
  if (!project) throw new AnalyzeError('unsupported')

  const summary = maskAll<ProjectSummary>({
    name: project.name, migrations: project.migrations.map(({ path, content }) => ({ path, content })),
    notes: [
      project.otherMigrationDirs.length > 0 && `다른 마이그레이션 폴더: ${project.otherMigrationDirs.join(', ')}`,
      excluded.length > 0 && `빌드 결과로 보이는 폴더: ${excluded.slice(0, SHOWN).join(', ')}${excluded.length > SHOWN ? ` 외 ${excluded.length - SHOWN}개` : ''}`,
      files.some(({ path }) => /(^|\/)supabase\/functions\//.test(path)) && 'Supabase Edge Functions의 로그인 확인 (supabase/functions). 비밀 키만 확인했습니다.',
    ].filter((note) => note !== false),
  })
  onProject?.(summary)

  onProgress?.('code')
  const { modules, unparsed } = loadModules(files)
  const entries = checkEntries(modules, [...skipped, ...unparsed])
  const findings = [...checkSecrets(files, modules), ...entries]
  const unread = [...skipped, ...unparsed]
  if (unread.length > 0)
    findings.push({
      id: 'code/unparsed', ruleId: 'code/unparsed', status: 'inconclusive', title: '읽지 못한 코드 파일이 있습니다',
      impact: `파일 ${unread.length}개는 너무 크거나 문법을 읽을 수 없어 점검하지 못했습니다: ${unread.slice(0, SHOWN).join(', ')}${unread.length > SHOWN ? ` 외 ${unread.length - SHOWN}개` : ''}`,
      evidence: [],
    })

  const notes = [
    modules.size === 0 && unread.length === 0 && '비밀 키와 서버 코드. ZIP에 코드 파일이 없습니다.',
    modules.size > 0 && entries.length === 0 && '서버 코드의 로그인 확인. API 경로나 서버 함수를 찾지 못했습니다.',
  ].filter((note) => note !== false)

  return { ...summary, ...maskAll({ findings }), notes: [...summary.notes, ...notes] }
}

/** 이름, 경로처럼 키가 있을 것 같지 않은 곳까지 모두 가린다. */
function maskAll<T>(value: T): T {
  if (typeof value === 'string') return maskSecrets(value) as T
  if (Array.isArray(value)) return value.map(maskAll) as T
  if (typeof value !== 'object' || value === null) return value
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, maskAll(inner)])) as T
}
