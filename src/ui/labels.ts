import type { VerifyResult } from '../core/rls/scan'
import type { Actor, AttackResult, Operation, Severity, Status } from '../core/rls/types'
import type { Step } from '../flow/protocol'

export const STATUS_LABEL: Record<Status, string> = {
  reproduced: '재현됨', confirmed: '확인됨', needs_review: '확인 필요', passed: '통과', inconclusive: '판정 불가',
}
export const SEVERITY_LABEL: Record<Severity, string> = { high: '심각도 높음', medium: '심각도 중간', low: '심각도 낮음' }
export const ACTOR_LABEL: Record<Actor, string> = { anon: '비회원', userB: '다른 회원', userA: '본인' }
export const OPERATION_LABEL: Record<Operation, string> = { select: '읽기', insert: '추가', update: '수정', delete: '삭제' }
export const CODE_STEPS: [Step, string][] = [['read', '파일 읽기'], ['code', '코드 분석']]
export const STEPS: [Step, string][] = [['db', 'DB 준비'], ['migrate', 'SQL 실행'], ['seed', '테스트 회원 만들기'], ['attack', '공격 재현']]
export const DISCLAIMER = '이 결과는 모든 취약점을 찾거나 안전을 보장하지 않습니다.'

export function outcomeLabel(attack: AttackResult): string {
  if (attack.outcome === 'error') return '오류'
  if (attack.actor === 'userA') return attack.outcome === 'allowed' ? '됨' : '안 됨'
  if (attack.outcome === 'blocked') return '막힘'
  return attack.condition ? '조건부로 뚫림' : '뚫림'
}

const list = (operations: Operation[]) => [...new Set(operations)].map((operation) => OPERATION_LABEL[operation]).join(', ')

/** 수정이 실패한 이유. 성공했으면 빈 배열 */
export function failureReasons(result: VerifyResult, before: AttackResult[]): string[] {
  if (result.fixed) return []
  if (result.error) return [result.error]
  const wasOpen = (a: AttackResult) => before.some((b) => b.actor === a.actor && b.operation === a.operation && b.outcome === 'allowed')
  const still = result.after.filter((a) => a.actor !== 'userA' && !a.roster && wasOpen(a))
  const open = still.filter((a) => a.outcome === 'allowed')
  const failed = still.filter((a) => a.outcome === 'error')
  return [
    !result.attacksBlocked && open.length > 0 && `여전히 뚫립니다: ${list(open.map((a) => a.operation))}`,
    !result.attacksBlocked && failed.length > 0 && `오류가 나서 막혔는지 확인하지 못했습니다: ${list(failed.map((a) => a.operation))}`,
    result.lostAccess.length > 0 && `본인이 못 쓰게 됐습니다: ${list(result.lostAccess)}`,
    result.newlyExposed.length > 0 &&
      `새로 열렸습니다: ${result.newlyExposed.map((e) => `${ACTOR_LABEL[e.actor]} ${OPERATION_LABEL[e.operation]}`).join(', ')}`,
  ].filter((reason) => reason !== false)
}
