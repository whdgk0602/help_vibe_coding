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
  /** SELECT로 읽힌 행의 서로 다른 소유자 수 */
  owners?: number
  /** SELECT로 읽을 수 있는 컬럼 */
  columns?: string[]
  /** SELECT로 실제 반환된 행. 최대 5개이며 차단된 경우 본인 행만 있을 수 있음 */
  rows?: Record<string, string | null>[]
  /** rows와 같은 순서로, 그 행이 누구의 테스트 데이터인지 */
  who?: ('userA' | 'userB' | null)[]
  /** 이 권한 명단에 들어 있을 때만 성공함 */
  roster?: string
  /** WHERE 없는 요청에서만 성공함. Supabase API는 기본 설정에서 이런 요청을 막는다. */
  blind?: boolean
  /** 행이 이 조건을 만족하는 상태일 때만 성공함 (정책 식) */
  condition?: string
  /** condition이 이 행이 가리키는 부모 행의 상태일 때, 그 상태 */
  parent?: { table: string; values: Record<string, string | null> }[]
  /** 막혔지만, 이 조건을 만족하는 상태로는 시험하지 못함 (정책 식) */
  untested?: string
  /** 회원이 자기 user_metadata를 이 값으로 바꿨을 때만 성공함 */
  metadata?: Record<string, string | boolean>
  /** 회원이 자기 행을 이렇게 바꾸거나 추가했을 때만 성공함 */
  promoted?: {
    table: string
    values: Record<string, string>
    by: 'update' | 'insert'
    /** 권한을 정하지 않아 회원이 계속 써도 되는 컬럼. 막아야 하는 작업마다 있다. */
    keep: { update?: string[]; insert?: string[] }
  }
  /** 다른 조직에서만 권한이 있는 회원으로 성공함. values는 그 조직에서 가진 역할 */
  elsewhere?: { table: string; organization: string; column: string; values: Record<string, string> }
  /** 같은 방에 있는 상대가 다른 회원의 이름으로 추가함. column은 쓴 사람, parent는 함께 있는 방. 같은 행의 상대면 parent가 없다. own이면 parent는 B 자신의 행이다. */
  roommate?: { column: string; parent?: string; own?: boolean }
  /** 회원이 스스로 같은 조직에 들어갔을 때만 성공함. raised가 아니면 들어가기만 해도 열리므로 roster도 함께 있다. */
  joined?: {
    /** 구성원 테이블 */
    table: string
    /** 들어간 조직의 테이블과, 구성원 테이블에서 그것을 가리키는 컬럼 */
    parent: string
    column: string
    by: 'insert' | 'update'
    /** 들어가면서 함께 적은 역할이나 상태 */
    values: Record<string, string>
    /** 적은 값이 기본값과 다르다. 스스로 권한을 준 것이다. */
    raised: boolean
    /** 회원이 그 조직을 볼 수 있음. 아니면 id를 따로 알아야 한다. */
    visible: boolean
  }
  /** table이 뷰임. labels는 읽힌 A의 민감한 값, base는 뷰로 바꾼 원본 테이블 */
  view?: { labels: string[]; base?: string; /** 뷰가 부르는 함수를 통해 나옴 */ through?: boolean }
  /** table이 함수임. weak면 의도한 동작이거나 명단에 있을 때만 되는 일일 수 있다. */
  routine?: {
    signature: string
    /** 나온 A의 민감한 값 */
    labels: string[]
    /** 함수가 바꾸거나 읽은 테이블과 한 일. altered는 상태나 글자가 바뀐 것, taken은 주인이 부른 회원으로 바뀐 것, changed는 좋아요처럼 의도했을 수 있는 변경 */
    base?: string
    kind?: 'deleted' | 'written' | 'altered' | 'taken' | 'changed' | 'added' | 'joined' | 'raisedSelf' | 'raisedOther'
    /** 바뀐 컬럼 */
    columns?: string[]
    weak?: boolean
  }
  code?: string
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
  /** 이 판정이 기대는 가정 */
  note?: string
}

export const USER_A = '00000000-0000-4000-8000-00000000000a'
export const USER_B = '00000000-0000-4000-8000-00000000000b'
