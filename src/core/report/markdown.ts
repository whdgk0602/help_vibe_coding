import type { MigrationFailure } from '../rls/migrate'
import type { Finding, Status } from '../rls/types'
import { maskSecrets } from '../rules/secrets'
import { ACTOR_LABEL, DISCLAIMER, OPERATION_LABEL, outcomeLabel, rosterNote, SEVERITY_LABEL, STATUS_LABEL, TESTED_ACTORS } from './labels'

export interface Report {
  project: string
  /** YYYY-MM-DD */
  date: string
  findings: Finding[]
  failures: MigrationFailure[]
  notes: string[]
  /** 테이블 → 화면에 있는 수정 SQL과, 그 SQL을 적용해 본 결과 */
  fixes: Record<string, { sql: string; result: 'fixed' | 'failed' | 'untested'; rosters: string[] }>
}

const STATUSES: Status[] = ['reproduced', 'confirmed', 'needs_review', 'passed', 'inconclusive']
const FIX_RESULT = {
  fixed: '새 연습용 DB에 적용해 타인의 접근이 막히고 본인은 그대로 쓸 수 있는 것을 확인했습니다.',
  failed: '적용해 봤지만 아직 고쳐지지 않았습니다.',
  untested: '아직 적용해 보지 않은 SQL입니다.',
}

/** 올린 코드에서 온 글자가 Markdown이나 HTML로 해석되지 않게 한다. 기호를 바꾸면 키를 알아볼 수 없으므로 먼저 가린다. */
const plain = (text: string) => maskSecrets(text).replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]<>|#&~]/g, '\\$&')
  .replace(/:(?=\/\/)/g, '\\:').replace(/\bwww\./gi, (match) => `${match.slice(0, -1)}\\.`)
  .replace(/^[-+]/, '\\$&').replace(/^(\d+)([.)])/, '$1\\$2')
const longest = (text: string) => Math.max(0, ...[...text.matchAll(/`+/g)].map(([run]) => run.length))
const inline = (text: string) => {
  const one = text.replace(/\s+/g, ' ')
  const mark = '`'.repeat(longest(one) + 1)
  return one.startsWith('`') || one.endsWith('`') ? `${mark} ${one} ${mark}` : mark + one + mark
}
const block = (text: string, language = '') => {
  const mark = '`'.repeat(Math.max(3, longest(text) + 1))
  return `${mark}${language}\n${text}\n${mark}`
}

export function toMarkdown({ project, date, findings, failures, notes, fixes }: Report): string {
  const count = (status: Status) => findings.filter((f) => f.status === status).length
  const passed = findings.filter((f) => f.status === 'passed')
  const parts = [
    `# ${plain(project)} 점검 결과`,
    `${date}에 뚫어봄으로 점검했습니다. ${DISCLAIMER}`,
    '이 파일에는 코드 일부가 들어 있습니다. Supabase 비밀 키만 가립니다. 공유하기 전에 다른 키나 비밀번호가 없는지 확인하세요.',
    `| 상태 | 개수 |\n|---|---|\n${STATUSES.filter((s) => s !== 'confirmed' || count(s) > 0).map((s) => `| ${STATUS_LABEL[s]} | ${count(s)} |`).join('\n')}`,
    ...findings.filter((f) => f.status !== 'passed').flatMap((finding) => describe(finding, fixes)),
    ...section('통과한 점검', passed.map((f) => plain(f.title))),
    ...section('점검하지 않은 것', notes.map(plain)),
    ...section('실행하지 못한 SQL', failures.map((f) => `${inline(f.file)} ${f.line}번째 줄: ${plain(f.message)}`)),
  ]
  return maskSecrets(`${parts.join('\n\n')}\n`)
}

function describe(finding: Finding, fixes: Report['fixes']): string[] {
  const { status, severity, location, evidence, fix, note } = finding
  const table = finding.id.slice(finding.ruleId.length + 1)
  // 명단에 있어야만 되는 접근은 화면에서처럼 뺀다.
  const attacks = evidence.flatMap((e) => (e.kind === 'attack' && !e.result.blind && (e.result.actor === 'userA' || !e.result.roster) ? [e.result] : []))
  const code = evidence.find((e) => e.kind === 'code')
  const shown = fix?.sql === undefined ? undefined : fixes[table] ?? { sql: fix.sql, result: 'untested' as const, rosters: [] }
  return [
    `## ${plain(finding.title)}`,
    [STATUS_LABEL[status], severity && SEVERITY_LABEL[severity]].filter(Boolean).join(', '),
    plain(finding.impact),
    note && plain(note),
    location && `${inline(location.file)} ${location.line}번째 줄`,
    attacks.length > 0 && `시도한 일과 결과:\n\n${attacks.map((a) => `- ${ACTOR_LABEL[a.actor]}, ${OPERATION_LABEL[a.operation]}: ${outcomeLabel(a)}`).join('\n')}`,
    code && block(code.excerpt),
    fix && `고치는 방법: ${plain(fix.guidance)}`,
    shown && `${block(shown.sql, 'sql')}\n\n${FIX_RESULT[shown.result]}`,
    shown && shown.rosters.length > 0 && plain(rosterNote(shown.rosters)),
    shown && shown.result !== 'untested' && TESTED_ACTORS,
  ].filter((part): part is string => Boolean(part))
}

const section = (title: string, lines: string[]) => (lines.length > 0 ? [`## ${title}`, lines.map((line) => `- ${line}`).join('\n')] : [])

export const fileName = (project: string, date: string) => `뚫어봄-${project.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 60)}-${date}.md`
