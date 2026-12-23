export type Status = 'reproduced' | 'confirmed' | 'needs_review' | 'passed' | 'inconclusive'
export type Severity = 'high' | 'medium' | 'low'
export type Actor = 'anon' | 'userA' | 'userB'
export type Operation = 'select' | 'insert' | 'update' | 'delete'

/** legacy: 새 public 테이블에 자동 GRANT. explicit: 직접 GRANT해야 접근 가능. */
export type GrantMode = 'legacy' | 'explicit'

export interface AttackResult {
  actor: Actor
  operation: Operation
  table: string
  outcome: 'allowed' | 'blocked' | 'error'
  affectedRows: number
  message?: string
}

export type Evidence = { kind: 'code'; excerpt: string } | { kind: 'attack'; result: AttackResult }

export interface Finding {
  id: string
  ruleId: string
  status: Status
  severity?: Severity
  title: string
  impact: string
  location?: { file: string; line: number }
  evidence: Evidence[]
  fix?: { sql?: string; guidance: string }
}

export const USER_A = '00000000-0000-4000-8000-00000000000a'
export const USER_B = '00000000-0000-4000-8000-00000000000b'
