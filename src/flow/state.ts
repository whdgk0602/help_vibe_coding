import type { SqlFile } from '../core/rls/migrate'
import type { ScanResult, VerifyResult } from '../core/rls/scan'
import { EngineError, type Step } from './protocol'

export interface Project {
  name: string
  files: SqlFile[]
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
  | { screen: 'start'; error?: string }
  | { screen: 'progress'; project: Project; step: Step }
  | ResultState

export type Action =
  | { type: 'started'; project: Project }
  | { type: 'progressed'; step: Step }
  | { type: 'scanned'; scan: ScanResult }
  | { type: 'failed'; message: string }
  | { type: 'cancelled' }
  | { type: 'opened'; id: string }
  | { type: 'closed' }
  | { type: 'restarted' }
  | { type: 'publicToggled'; table: string }
  | { type: 'verified'; table: string; verification: Verification | null }

export function reducer(state: State, action: Action): State {
  if (action.type === 'started') return { screen: 'progress', project: action.project, step: 'db' }
  if (action.type === 'restarted') return { screen: 'start' }

  if (state.screen === 'progress') {
    if (action.type === 'progressed') return { ...state, step: action.step }
    if (action.type === 'cancelled') return { screen: 'start' }
    if (action.type === 'failed') return { screen: 'start', error: action.message }
    if (action.type === 'scanned')
      return { screen: 'result', project: state.project, scan: action.scan, publicTables: [], appliedPublicTables: [], verifications: {}, rescanning: false }
  }
  if (state.screen !== 'result') return state

  switch (action.type) {
    case 'scanned': {
      const stillThere = action.scan.findings.some((f) => f.id === state.selected)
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

/** 화면에 있는 SQL을 검증한 결과만 돌려준다. */
export function verificationOf(all: Record<string, Verification>, table: string, sql: string | undefined): Verification | undefined {
  return all[table]?.sql === sql ? all[table] : undefined
}

export function counts(scan: ScanResult) {
  const count = (status: string) => scan.findings.filter((f) => f.status === status).length
  return { reproduced: count('reproduced'), needsReview: count('needs_review'), passed: count('passed'), inconclusive: count('inconclusive') }
}

export function errorMessage(error: unknown): string {
  const kind = error instanceof EngineError ? error.kind : 'failed'
  if (kind === 'timeout') return '60초 안에 끝나지 않아 중단했습니다. 다시 시도해 주세요.'
  if (kind === 'load')
    return '분석 도구를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요. 계속되면 최신 Chrome이나 Edge를 써 주세요.'
  return `점검하지 못했습니다: ${error instanceof Error ? error.message : String(error)}`
}
