import { readArchive } from './archive/read'
import { AnalyzeError } from './errors'
import { detectProject } from './project/detect'
import { loadModules } from './project/modules'
import type { SqlFile } from './rls/migrate'
import type { Finding } from './rls/types'
import { checkEntries } from './rules/entries'
import { checkSecrets, maskSecrets } from './rules/secrets'

export { AnalyzeError }

export interface Analysis {
  name: string
  /** 비밀 키를 가린 SQL */
  migrations: SqlFile[]
  findings: Finding[]
  /** 점검하지 않은 것 */
  notes: string[]
}

const SHOWN = 10

/** ZIP을 풀고 코드를 점검한다. 올린 코드는 읽기만 하고 실행하지 않는다. */
export function analyze(data: Uint8Array, onProgress?: (step: 'read' | 'code') => void): Analysis {
  onProgress?.('read')
  const { files, skipped } = readArchive(data)
  const project = detectProject(files)
  if (!project) throw new AnalyzeError('unsupported')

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
    project.otherMigrationDirs.length > 0 && `다른 마이그레이션 폴더: ${project.otherMigrationDirs.join(', ')}`,
    files.some(({ path }) => /(^|\/)supabase\/functions\//.test(path)) && 'Supabase Edge Functions의 로그인 확인 (supabase/functions). 비밀 키만 확인했습니다.',
    modules.size === 0 && unread.length === 0 && '비밀 키와 서버 코드. ZIP에 코드 파일이 없습니다.',
    modules.size > 0 && entries.length === 0 && '서버 코드의 로그인 확인. API 경로나 서버 함수를 찾지 못했습니다.',
  ].filter((note) => note !== false)

  return {
    name: project.name, findings, notes,
    migrations: project.migrations.map(({ path, content }) => ({ path, content: maskSecrets(content) })),
  }
}
