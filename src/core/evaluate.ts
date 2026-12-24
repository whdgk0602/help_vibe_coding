import type { Finding } from './rls/types'

export interface Case {
  name: string
  expected: { findings: { ruleId: string; status: string; table?: string; file?: string }[] }
  findings: Finding[]
}

export interface Ratio {
  count: number
  total: number
}

export interface Score {
  /** 실제 취약점 중 찾은 것 */
  recall: Ratio
  /** 취약하다고 한 것 중 실제 취약점 */
  precision: Ratio
  /** 모든 점검 결과 중 판정 불가 */
  inconclusive: Ratio
  needsReview: number
  /** 확인 필요가 정답인 항목 중 확인 필요로 알린 것 */
  review: Ratio
  byRule: Record<string, { found: number; missed: number; wrong: number }>
  mistakes: { name: string; ruleId: string; target: string; kind: 'missed' | 'wrong'; actual: string }[]
}

const isDetected = (status: string) => status === 'reproduced' || status === 'confirmed'

/** DB 규칙은 테이블, 코드 규칙은 파일 */
export const targetOf = (finding: Finding): string =>
  (finding.ruleId.startsWith('rls/') ? finding.id.slice(finding.ruleId.length + 1) : finding.location?.file ?? '')

/** 재현됨과 확인됨만 탐지로 센다. */
export function score(cases: Case[]): Score {
  const result: Score = {
    recall: { count: 0, total: 0 }, precision: { count: 0, total: 0 }, inconclusive: { count: 0, total: 0 }, needsReview: 0, review: { count: 0, total: 0 }, byRule: {}, mistakes: [],
  }
  const rule = (id: string) => (result.byRule[id] ??= { found: 0, missed: 0, wrong: 0 })
  for (const { name, expected, findings } of cases) {
    const keyed = findings.map((f) => ({ ...f, target: targetOf(f) }))
    const answers = expected.findings.map((f) => ({ ruleId: f.ruleId, status: f.status, target: f.table ?? f.file ?? '' }))
    result.inconclusive.total += findings.length
    result.inconclusive.count += findings.filter((f) => f.status === 'inconclusive').length
    result.needsReview += findings.filter((f) => f.status === 'needs_review').length

    for (const { ruleId, status, target } of answers) {
      const actual = keyed.filter((f) => f.ruleId === ruleId && f.target === target).map((f) => f.status)
      if (!isDetected(status)) {
        result.review.total++
        if (actual.includes('needs_review')) result.review.count++
        continue
      }
      result.recall.total++
      if (actual.some(isDetected)) {
        result.recall.count++
        rule(ruleId).found++
      } else {
        rule(ruleId).missed++
        result.mistakes.push({ name, ruleId, target, kind: 'missed', actual: actual[0] ?? '없음' })
      }
    }
    const detected = new Map(keyed.filter((f) => isDetected(f.status)).map((f) => [`${f.ruleId} ${f.target}`, f]))
    for (const { ruleId, target, status } of detected.values()) {
      result.precision.total++
      if (answers.some((a) => a.ruleId === ruleId && a.target === target && isDetected(a.status))) result.precision.count++
      else {
        rule(ruleId).wrong++
        result.mistakes.push({ name, ruleId, target, kind: 'wrong', actual: status })
      }
    }
  }
  return result
}
