import { AnalyzeError, type AnalyzeErrorKind } from '../core/errors'
import type { Report } from '../core/report/markdown'
import { sortFindings } from '../core/rls/judge'
import type { SqlFile } from '../core/rls/migrate'
import type { ScanResult, VerifyResult } from '../core/rls/scan'
import type { AttackResult, Finding } from '../core/rls/types'
import { EngineError, type Step } from './protocol'

export interface Project {
  name: string
  files: SqlFile[]
  /** 사용자가 올린 프로젝트. 내장 예제에는 코드 점검이 없다. */
  uploaded?: boolean
  codeFindings?: Finding[]
  /** 점검하지 않은 것 */
  notes?: string[]
}

export type Verification =
  | { status: 'running'; sql: string }
  | { status: 'done'; sql: string; result: VerifyResult }
  | { status: 'error'; sql: string; message: string }

export interface ResultState {
  screen: 'result'
  project: Project
  scan: ScanResult
  publicTables: string[]
  /** 마지막으로 점검에 성공한 공개 설정. 다시 점검하다 실패하면 되돌린다. */
  appliedPublicTables: string[]
  /** Finding.id. 있으면 상세 화면 */
  selected?: string
  /** 테이블별 재검증 */
  verifications: Record<string, Verification>
  rescanning: boolean
  error?: string
}

export type State =
  | { screen: 'start'; error?: string; fromUpload?: boolean }
  /** ZIP을 읽는 동안은 project가 없다. */
  | { screen: 'progress'; project?: Project; step: Step; done?: number; total?: number }
  | ResultState

export type Action =
  | { type: 'reading' }
  | { type: 'started'; project: Project }
  | { type: 'progressed'; step: Step; done?: number; total?: number }
  | { type: 'scanned'; scan: ScanResult }
  | { type: 'failed'; message: string }
  | { type: 'cancelled' }
  | { type: 'opened'; id: string }
  | { type: 'closed' }
  | { type: 'restarted' }
  | { type: 'publicToggled'; table: string }
  | { type: 'verified'; table: string; verification: Verification | null }

export function reducer(state: State, action: Action): State {
  if (action.type === 'reading') return { screen: 'progress', step: 'read' }
  if (action.type === 'started') return { screen: 'progress', project: action.project, step: 'db' }
  if (action.type === 'restarted') return { screen: 'start' }

  if (state.screen === 'progress') {
    if (action.type === 'progressed') {
      const { step, done, total } = action
      return { screen: 'progress', ...(state.project && { project: state.project }), step, ...(total !== undefined && { done, total }) }
    }
    if (action.type === 'cancelled') return { screen: 'start' }
    if (action.type === 'failed') {
      if (!state.project) return { screen: 'start', error: action.message, fromUpload: true }
      if (!state.project.uploaded) return { screen: 'start', error: action.message }
      return resultOf(state.project, unscanned('rls/failed', action.message))
    }
    if (action.type === 'scanned' && state.project) return resultOf(state.project, action.scan)
  }
  if (state.screen !== 'result') return state

  switch (action.type) {
    case 'scanned': {
      const stillThere = findingsOf({ ...state, scan: action.scan }).some((f) => f.id === state.selected)
      return { ...state, scan: action.scan, appliedPublicTables: state.publicTables, rescanning: false, error: undefined, selected: stillThere ? state.selected : undefined }
    }
    case 'failed':
      return { ...state, publicTables: state.appliedPublicTables, rescanning: false, error: action.message }
    case 'opened':
      return { ...state, selected: action.id }
    case 'closed':
      return { ...state, selected: undefined }
    case 'publicToggled': {
      const { [action.table]: _removed, ...verifications } = state.verifications
      const publicTables = state.publicTables.includes(action.table)
        ? state.publicTables.filter((table) => table !== action.table) : [...state.publicTables, action.table]
      return { ...state, publicTables, verifications, rescanning: true, error: undefined }
    }
    case 'verified': {
      const { [action.table]: _previous, ...others } = state.verifications
      return { ...state, verifications: action.verification ? { ...others, [action.table]: action.verification } : others }
    }
    default:
      return state
  }
}

const resultOf = (project: Project, scan: ScanResult): ResultState =>
  ({ screen: 'result', project, scan, publicTables: [], appliedPublicTables: [], verifications: {}, rescanning: false })

/** DB 점검을 하지 못했을 때의 결과 */
export function unscanned(rule: 'rls/none' | 'rls/failed', reason = 'supabase/migrations 폴더의 SQL이 없어 연습용 DB를 만들 수 없습니다. Supabase CLI의 db pull 명령으로 SQL을 만든 뒤 다시 올려 주세요.'): ScanResult {
  return {
    attacks: [], failures: [], grantMode: 'legacy',
    findings: [{ id: rule, ruleId: rule, status: 'inconclusive', title: 'DB 접근 규칙을 점검하지 못했습니다', impact: reason, evidence: [] }],
  }
}

/** DB 점검과 코드 점검의 결과를 심한 것부터 */
export const findingsOf = ({ project, scan }: Pick<ResultState, 'project' | 'scan'>): Finding[] =>
  sortFindings([...scan.findings, ...(project.codeFindings ?? [])])

/** 화면에 있는 SQL을 검증한 결과만 돌려준다. */
export function verificationOf(all: Record<string, Verification>, table: string, sql: string | undefined): Verification | undefined {
  return all[table]?.sql === sql ? all[table] : undefined
}

/** 다시 공격했을 때 다른 회원에게 접근을 허용한 명단 */
export const rostersOf = (attacks: AttackResult[]): string[] =>
  [...new Set(attacks.flatMap((a) => (a.actor === 'userB' && a.roster ? [a.roster.replace('public.', '')] : [])))]

/** 화면에 있는 수정 SQL과 그 SQL을 적용해 본 결과. 다른 SQL을 확인한 결과는 쓰지 않는다. */
export function fixesOf(state: ResultState, drafts: Record<string, string>): Report['fixes'] {
  return Object.fromEntries(findingsOf(state).filter((f) => f.fix?.sql !== undefined).map((f) => {
    const table = f.id.slice(f.ruleId.length + 1)
    const sql = drafts[table] ?? f.fix!.sql!
    const verification = verificationOf(state.verifications, table, sql)
    if (verification?.status !== 'done') return [table, { sql, result: 'untested', rosters: [] }]
    return [table, { sql, result: verification.result.fixed ? 'fixed' : 'failed', rosters: rostersOf(verification.result.after) }]
  }))
}

export function counts(findings: Finding[]) {
  const count = (status: string) => findings.filter((f) => f.status === status).length
  return { reproduced: count('reproduced'), confirmed: count('confirmed'), needsReview: count('needs_review'), passed: count('passed'), inconclusive: count('inconclusive') }
}

const ANALYZE_MESSAGE: Record<AnalyzeErrorKind, string> = {
  'not-zip': 'ZIP 파일을 열 수 없습니다. 압축을 다시 만들어 올려 주세요.',
  'too-large': '파일이 너무 큽니다. node_modules와 .next를 빼고 다시 압축해 주세요. (압축 20MB, 해제 후 100MB까지)',
  'too-many': '파일이 5,000개를 넘습니다. node_modules와 .next를 빼고 다시 압축해 주세요.',
  'unsafe-path': '안전하지 않은 경로가 들어 있어 열지 않았습니다.',
  encrypted: '암호가 걸린 ZIP은 열 수 없습니다.',
  unsupported: 'Next.js 앱이나 supabase/migrations 폴더를 찾지 못했습니다.',
}

export function errorMessage(error: unknown): string {
  if (error instanceof AnalyzeError) return ANALYZE_MESSAGE[error.kind]
  const kind = error instanceof EngineError ? error.kind : 'failed'
  if (kind === 'timeout') return '너무 오래 걸려 중단했습니다. 다시 시도해 주세요.'
  if (kind === 'load')
    return '분석 도구를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요. 계속되면 최신 Chrome이나 Edge를 써 주세요.'
  return `점검하지 못했습니다: ${error instanceof Error ? error.message : String(error)}`
}
