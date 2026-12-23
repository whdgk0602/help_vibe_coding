import type { SqlFile } from '../core/rls/migrate'
import type { ScanResult, VerifyResult } from '../core/rls/scan'

export type Step = 'db' | 'migrate' | 'seed' | 'attack'

export type EngineRequest =
  | { id: number; type: 'warm' }
  | { id: number; type: 'scan'; files: SqlFile[]; publicTables: string[] }
  | { id: number; type: 'verify'; files: SqlFile[]; table: string; fixSql: string; before: ScanResult }

export type EngineResponse =
  | { id: number; type: 'progress'; step: Step; done?: number; total?: number }
  | { id: number; type: 'done'; result: ScanResult | VerifyResult | null }
  /** load: 분석 도구(WASM)를 불러오지 못함 */
  | { id: number; type: 'failed'; message: string; load?: boolean }

export type EngineErrorKind = 'timeout' | 'cancelled' | 'load' | 'failed'

export class EngineError extends Error {
  constructor(readonly kind: EngineErrorKind, message: string = kind) {
    super(message)
  }
}
