import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { analyze } from '../../src/core/analyze'
import type { SqlFile } from '../../src/core/rls/migrate'
import { scan, type ScanResult } from '../../src/core/rls/scan'
import type { Finding } from '../../src/core/rls/types'
import { jwt, PUBLISHABLE, SECRET } from './code'

export interface Expected {
  /** table은 DB 규칙, file은 코드 규칙 */
  findings: { ruleId: string; status: string; table?: string; file?: string }[]
  /** 제안한 수정 SQL로 고쳐져야 하는 테이블 */
  fixable?: string[]
}

/** 저장소 검사 도구가 실제 키로 보지 않게, 예제에는 자리만 적어 두고 읽을 때 채운다. */
const KEYS: Record<string, string> = {
  '{{SB_SECRET}}': SECRET, '{{SB_PUBLISHABLE}}': PUBLISHABLE, '{{SERVICE_ROLE_JWT}}': jwt('service_role'), '{{ANON_JWT}}': jwt('anon'),
}

export const readExpected = (folder: string) => JSON.parse(readFileSync(join(folder, 'expected.json'), 'utf8')) as Expected

/** 예제 폴더를 앱과 같은 방법으로 점검한다. migrations만 있는 예제는 SQL만 점검한다. */
export async function checkFixture(folder: string): Promise<{ files: SqlFile[]; findings: Finding[]; result?: ScanResult }> {
  if (existsSync(join(folder, 'migrations'))) {
    const files = readdirSync(join(folder, 'migrations')).map((path) => ({ path, content: readFileSync(join(folder, 'migrations', path), 'utf8') }))
    const result = await scan(files)
    return { files, findings: result.findings, result }
  }
  const paths = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && f.name !== 'expected.json').map((f) => join(f.parentPath, f.name))
  const analysis = analyze(zipSync(Object.fromEntries(paths.map((path) =>
    [path.slice(folder.length + 1).replaceAll('\\', '/'), strToU8(readFileSync(path, 'utf8').replace(/\{\{\w+\}\}/g, (key) => KEYS[key] ?? key))]))))
  const result = analysis.migrations.length > 0 ? await scan(analysis.migrations) : undefined
  return { files: analysis.migrations, findings: [...(result?.findings ?? []), ...analysis.findings], result }
}
