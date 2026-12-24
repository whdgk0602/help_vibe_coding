import type { Actor, AttackResult, Operation, Severity, Status } from '../rls/types'

export const STATUS_LABEL: Record<Status, string> = {
  reproduced: '재현됨', confirmed: '확인됨', needs_review: '확인 필요', passed: '통과', inconclusive: '판정 불가',
}
export const SEVERITY_LABEL: Record<Severity, string> = { high: '심각도 높음', medium: '심각도 중간', low: '심각도 낮음' }
export const ACTOR_LABEL: Record<Actor, string> = { anon: '비회원', userB: '다른 회원', userA: '본인' }
export const OPERATION_LABEL: Record<Operation, string> = { select: '읽기', insert: '추가', update: '수정', delete: '삭제' }
export const DISCLAIMER = '이 결과는 모든 취약점을 찾거나 안전을 보장하지 않습니다.'

export const TESTED_ACTORS = '비회원, 다른 회원, 본인으로만 시험했습니다. 관리자나 팀원의 접근은 앱에서 따로 확인하세요.'
export const rosterNote = (rosters: string[]) => `${rosters.join(', ')} 명단에 있는 회원은 여전히 접근할 수 있습니다.`

export function outcomeLabel(attack: AttackResult): string {
  if (attack.outcome === 'error') return '오류'
  if (attack.actor === 'userA') return attack.outcome === 'allowed' ? '됨' : '안 됨'
  if (attack.outcome === 'blocked') return '막힘'
  return attack.condition ? '조건부로 뚫림' : '뚫림'
}
