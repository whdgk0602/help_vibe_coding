import type { VerifyResult } from '../core/rls/scan'
import { ACTOR_LABEL, OPERATION_LABEL } from '../core/report/labels'
import type { AttackResult, Operation } from '../core/rls/types'
import type { Step } from '../flow/protocol'

export * from '../core/report/labels'

export const CODE_STEPS: [Step, string][] = [['read', '파일 읽기'], ['code', '코드 분석']]
export const STEPS: [Step, string][] = [['db', 'DB 준비'], ['migrate', 'SQL 실행'], ['seed', '테스트 회원 만들기'], ['attack', '공격 재현']]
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
    result.lostAccess.length > 0 && `본인이 못 쓰게 됐습니다: ${list(result.lostAccess)}${result.lostTables ? ` (${result.lostTables.map((name) => name.replace('public.', '')).join(', ')})` : ''}`,
    result.newlyExposed.length > 0 &&
      `새로 열렸습니다: ${result.newlyExposed.map((e) => `${ACTOR_LABEL[e.actor]} ${OPERATION_LABEL[e.operation]}`).join(', ')}`,
  ].filter((reason) => reason !== false)
}
