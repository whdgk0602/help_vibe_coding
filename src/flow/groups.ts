import type { Finding } from '../core/rls/types'

export interface Group {
  key: string
  /** 묶은 항목일 때만 있다. */
  title?: string
  findings: Finding[]
}

const MIN = 4
const REVIEW: Record<string, string> = {
  'entry/no-auth': '로그인 확인을 살펴봐야 할 서버 코드', 'secrets/hardcoded': '비밀 키가 적힌 곳', 'secrets/public-name': '비밀 키로 보이는 공개 변수',
  'rls/read': '다른 사람이 읽을 수 있는 테이블', 'rls/roster': '명단으로 권한을 정하는 테이블', 'rls/join': '회원이 스스로 들어가면 데이터가 열리는 테이블',
  'rls/write': '다른 사람이 고치거나 지울 수 있는 테이블', 'rls/insert': '다른 사람이 추가할 수 있는 테이블',
  'rls/view': '접근 제한을 우회할 수 있는 뷰', 'rls/definer': '접근 제한을 우회할 수 있는 함수',
  'rls/no-policy': '정책이 없어 아무도 쓸 수 없는 테이블', 'rls/policy-error': '접근 정책이 오류를 일으키는 테이블',
}
const UNKNOWN: Record<string, string> = {
  'rls/read': '읽기를 판정하지 못한 테이블', 'rls/write': '수정과 삭제를 판정하지 못한 테이블', 'rls/insert': '추가를 판정하지 못한 테이블',
  'entry/no-auth': '로그인 확인을 판정하지 못한 서버 코드',
}

/** 비슷한 항목이 많으면 하나로 묶는다. 이미 뚫렸거나 확인된 문제는 묶지 않는다. */
export function groupFindings(findings: Finding[]): Group[] {
  const keyOf = (f: Finding) => `${f.status} ${f.ruleId} ${f.severity ?? ''}`
  const similar = Map.groupBy(findings.filter((f) => f.status === 'needs_review' || f.status === 'inconclusive'), keyOf)
  const groups = new Map<string, Group>()
  for (const finding of findings) {
    const key = keyOf(finding)
    const all = similar.get(key) ?? []
    if (all.length < MIN) groups.set(finding.id, { key: finding.id, findings: [finding] })
    else if (!groups.has(key))
      groups.set(key, { key, title: (finding.status === 'inconclusive' ? UNKNOWN : REVIEW)[finding.ruleId] ?? '비슷한 항목', findings: all })
  }
  return [...groups.values()]
}
