import { type Catalog, partiesOf, sensitiveLabel, type TableInfo } from './catalog'
import { guardJoin } from './join'
import { metadataClaims } from './metadata'
import type { MigrationFailure } from './migrate'
import { type Promotions, untestedPrivileges } from './promotion'
import { openBranches, policiesFor } from './policy'
import type { AttackResult, Finding, Operation, Severity, Status } from './types'

export interface JudgeInput {
  catalog: Catalog
  attacks: AttackResult[]
  /** 테이블 → 테스트 데이터를 만들지 못한 이유 */
  seedFailed: Map<string, string>
  failures: MigrationFailure[]
  /** 사용자가 공개 의도로 지정한 테이블. 읽기 판정에만 적용한다. */
  publicTables: Set<string>
  /** 본인 것만 보이는 것을 확인한 뷰 */
  closedViews?: Set<string>
  /** 본인에게만 동작하는 것을 확인한 함수 */
  closedRoutines?: Set<string>
  /** 회원이 스스로 바꿀 수 있는 권한 값 */
  promotions?: Omit<Promotions, 'possible'>
}

export const RULE_OPERATIONS = {
  'rls/read': ['select'],
  'rls/write': ['update', 'delete'],
  'rls/insert': ['insert'],
} as const satisfies Record<string, Operation[]>

type AccessRule = keyof typeof RULE_OPERATIONS

/** 이 규칙이 시도하는 작업 */
export const operationsFor = (ruleId: string): readonly Operation[] =>
  ruleId === 'rls/view' || ruleId === 'rls/definer' ? ['select', 'insert', 'update', 'delete'] : RULE_OPERATIONS[ruleId as AccessRule] ?? []

const RULES = Object.keys(RULE_OPERATIONS) as AccessRule[]
const RULE_LABEL: Record<AccessRule, string> = { 'rls/read': '읽기', 'rls/write': '수정·삭제', 'rls/insert': '추가' }
const STATUS_ORDER: Status[] = ['reproduced', 'confirmed', 'needs_review', 'inconclusive', 'passed']
const SEVERITY_ORDER: Severity[] = ['high', 'medium', 'low']

/** 실행 결과만으로 판정한다. 분석하지 못한 항목은 통과가 아니라 판정 불가로 남긴다. */
export function judge(input: JudgeInput): Finding[] {
  const findings: Finding[] = []
  for (const table of input.catalog.tables) {
    const reason = unknownReason(table.name, input)
    if (reason) {
      findings.push(...RULES.map((rule) => inconclusive(rule, table.name, reason)))
      continue
    }
    const attacks = input.attacks.filter((attack) => attack.table === table.name)
    findings.push(...policyFindings(table, attacks), ...RULES.map((rule) => judgeAccess(rule, table, attacks, input)))
  }
  findings.push(...rosterFindings(input), ...joinFindings(input))

  const known = new Set(input.catalog.tables.map((table) => table.name))
  const lost = new Set(input.failures.flatMap((f) => (typeof f.scope === 'object' && 'tables' in f.scope ? f.scope.tables : [])))
  for (const name of lost)
    if (name.startsWith('public.') && !known.has(name))
      findings.push(...RULES.map((rule) => inconclusive(rule, name, unknownReason(name, input)!)))

  for (const failure of input.failures) {
    if (typeof failure.scope !== 'object' || 'tables' in failure.scope) continue
    const [ruleId, name, kind] = 'view' in failure.scope
      ? ['rls/view', failure.scope.view, '뷰'] : ['rls/definer', failure.scope.definer, '함수']
    const id = `${ruleId}:${name}`
    if (name.startsWith('public.') && !findings.some((f) => f.id === id))
      findings.push({ id, ruleId, status: 'inconclusive', title: `${short(name)} ${kind}를 점검하지 못했습니다.`, impact: describeFailure(failure), evidence: [] })
  }
  const leaking = input.attacks.filter((a) => a.view && a.actor !== 'userA' && a.outcome === 'allowed').map((a) => a.table)
  for (const view of new Set([...input.catalog.unsafeViews, ...leaking])) findings.push(judgeView(view, input))
  const leakingRoutines = input.attacks.filter((a) => a.routine && a.actor !== 'userA' && a.outcome === 'allowed').map((a) => a.table)
  for (const name of new Set([...input.catalog.definerFunctions, ...leakingRoutines])) findings.push(judgeRoutine(name, input))

  return sortFindings(findings)
}

/** 함수로만 되는 일이 있으면 원본 테이블의 접근 제한을 우회한 것이다. */
function judgeRoutine(routine: string, { attacks: all, closedRoutines }: JudgeInput): Finding {
  const attacks = all.filter((a) => a.routine && a.table === routine)
  const name = short(routine)
  const id = `rls/definer:${routine}`
  const allowed = attacks.filter((a) => a.actor !== 'userA' && a.outcome === 'allowed')
  const guidance = '함수 안에서 auth.uid()로 호출한 사람을 확인하는지 살펴보세요. 외부 호출이 필요 없으면 execute 권한을 회수하세요.'
  if (allowed.length === 0) {
    if (closedRoutines?.has(routine))
      return { id, ruleId: 'rls/definer', status: 'passed', evidence: asEvidence(attacks), title: `${name} 함수로 다른 사람의 데이터에 접근하지 못했습니다.`, impact: '이 점검에서는 문제가 나오지 않았습니다.' }
    return review('rls/definer', routine, `${name} 함수가 접근 제한을 우회할 수 있습니다.`, '이 함수는 만든 사람의 권한으로 실행되며 외부에서 호출할 수 있습니다.', guidance)
  }
  const whoOf = (some: AttackResult[]) => (some.some((a) => a.actor === 'anon') ? '비회원' : '다른 회원')
  const bypass = '이 함수는 만든 사람의 권한으로 실행되어 원본 테이블의 접근 정책을 따르지 않습니다.'
  const strong = allowed.filter((a) => !a.routine!.weak)
  if (strong.length === 0) {
    if (allowed.some((a) => a.routine!.kind === 'joined')) {
      const joined = allowed.filter((a) => a.routine!.kind === 'joined')
      return { ...review('rls/definer', routine, `${whoOf(joined)}이 ${name} 함수로 다른 회원의 ${short(joined[0]!.routine!.base!)}에 스스로 들어갈 수 있습니다.`,
        '초대 코드나 승인 없이 id만으로 들어갔습니다. 누구나 들어갈 수 있는 곳이라면 정상입니다. 아니라면 막아야 합니다.', guidance, attacks), severity: 'high' }
    }
    const reads = allowed.every((a) => a.operation === 'select')
    return review('rls/definer', routine, `${whoOf(allowed)}이 ${name} 함수로 원본 테이블에서는 막힌 ${reads ? '데이터를 읽을' : '일을 할'} 수 있습니다.`,
      `${reads ? '공개 이름이나 통계처럼 공개할 데이터라면' : '좋아요나 알림처럼 다른 회원의 데이터에 영향을 주는 기능이거나 명단에 있는 회원만 쓰는 함수라면'} 정상입니다. 아니라면 막아야 합니다.`, guidance, attacks)
  }
  const base = { id, ruleId: 'rls/definer', status: 'reproduced' as const, severity: 'high' as const, evidence: asEvidence(attacks), fix: {
    guidance: '함수 안에서 대상 행의 주인이 호출한 회원인지 확인하세요. 예: where 조건에 user_id = auth.uid()를 더합니다. 회원 id는 인자로 받지 말고 auth.uid()를 쓰세요. 앱에서 직접 부르지 않는 함수라면 public, anon, authenticated의 execute 권한을 모두 회수하세요. 앱의 동작이 달라질 수 있어 SQL은 자동으로 만들지 않았습니다.' } }
  const of = (...kinds: string[]) => strong.filter((a) => kinds.includes(a.routine!.kind ?? ''))
  const raised = [of('raisedOther'), of('raisedSelf')].find((some) => some.length > 0)
  if (raised)
    return { ...base, title: `${whoOf(raised)}이 ${name} 함수로 ${raised[0]!.routine!.kind === 'raisedSelf' ? '자기 권한을 올렸습니다' : '다른 회원의 권한을 바꿨습니다'}.`, impact: `${bypass} 권한이 필요한 데이터와 기능이 모두 열릴 수 있습니다.` }
  const writes = of('deleted', 'written', 'altered', 'taken')
  const labels = [...new Set(strong.flatMap((a) => a.routine!.labels))]
  if (writes.length > 0) {
    const verbs = [of('written', 'altered').length > 0 && '수정', of('deleted').length > 0 && '삭제'].filter(Boolean).join('·')
    const columns = [...new Set(writes.flatMap((a) => a.routine!.columns ?? []))]
    return { ...base, title: `${whoOf(writes)}이 ${name} 함수로 다른 회원의 ${short(writes[0]!.routine!.base!)} 데이터를 ${verbs ? `${verbs}했습니다` : '자기 것으로 바꿨습니다'}.`,
      impact: `${bypass} 다른 사람의 데이터를 망가뜨리거나 없앨 수 있습니다.${columns.length > 0 ? ` 바뀐 컬럼: ${columns.join(', ')}.` : ''}${labels.length > 0 ? ` ${objectOf(labels.join(', '))} 읽을 수도 있습니다.` : ''}` }
  }
  return { ...base, title: `${whoOf(strong)}이 ${name} 함수로 다른 회원의 ${objectOf(labels.join(', '))} 읽었습니다.`,
    impact: `${bypass} ${whoOf(strong) === '비회원' ? '로그인하지 않은 누구나' : '가입한 누구나'} 다른 사람의 개인정보를 가져갈 수 있습니다.` }
}

/** 뷰로만 되는 일이 있으면 원본 테이블의 접근 제한을 우회한 것이다. */
function judgeView(view: string, { attacks: all, closedViews }: JudgeInput): Finding {
  const attacks = all.filter((a) => a.table === view)
  const name = short(view)
  const guidance = `공개할 데이터가 아니라면 security_invoker를 켜세요. 예: alter view ${name} set (security_invoker = on);`
  const allowed = attacks.filter((a) => a.actor !== 'userA' && a.outcome === 'allowed')
  if (allowed.length === 0) {
    if (closedViews?.has(view))
      return { id: `rls/view:${view}`, ruleId: 'rls/view', status: 'passed', evidence: asEvidence(attacks), title: `${name} 뷰로 다른 사람의 데이터에 접근하지 못했습니다.`, impact: '이 점검에서는 문제가 나오지 않았습니다.' }
    return review('rls/view', view, `${name} 뷰가 접근 제한을 우회할 수 있습니다.`,
      '이 뷰는 만든 사람의 권한으로 실행되어, 원본 테이블의 RLS가 올바라도 모든 행이 보일 수 있습니다.', guidance)
  }
  const doing = (...operations: Operation[]) => allowed.filter((a) => operations.includes(a.operation))
  const whoOf = (some: AttackResult[]) => (some.some((a) => a.actor === 'anon') ? '비회원' : '다른 회원')
  const labels = [...new Set(allowed.flatMap((a) => a.view!.labels))]
  const writes = doing('update', 'delete')
  const inserts = doing('insert')
  const condition = allowed.find((a) => a.condition)?.condition
  if (condition) {
    const risky = labels.length > 0 || writes.length + inserts.length > 0
    return { ...review('rls/view', view, `특정 상태의 데이터는 ${name} 뷰로 다른 사람도 ${writes.length > 0 ? '바꿀' : '볼'} 수 있습니다.`,
      `원본 테이블에서는 막힌 데이터입니다. 이 조건을 만족하는 행에 접근했습니다: ${condition}${labels.length > 0 ? `. 읽힌 정보: ${labels.join(', ')}` : ''}`,
      `이 상태의 데이터를 공개하는 뷰라면 정상입니다. ${guidance}`, attacks), severity: risky ? 'high' : 'low' }
  }
  const base = { id: `rls/view:${view}`, ruleId: 'rls/view', status: 'reproduced' as const, evidence: asEvidence(attacks), fix: { guidance } }
  const bypass = '이 뷰는 원본 테이블의 접근 정책을 따르지 않습니다.'
  if (writes.length > 0) {
    const verbs = [writes.some((a) => a.operation === 'update') && '수정', writes.some((a) => a.operation === 'delete') && '삭제'].filter(Boolean).join('·')
    return { ...base, severity: 'high', title: `${whoOf(writes)}이 ${name} 뷰로 다른 회원의 ${short(writes[0]!.view!.base!)} 데이터를 ${verbs}했습니다.`,
      impact: `${bypass} 다른 사람의 데이터를 망가뜨리거나 없앨 수 있습니다.${labels.length > 0 ? ` ${objectOf(labels.join(', '))} 읽을 수도 있습니다.` : ''}` }
  }
  const exposed = allowed.filter((a) => a.view!.labels.length > 0)
  if (exposed.length > 0)
    return { ...base, severity: 'high', title: `${whoOf(exposed)}이 ${name} 뷰로 다른 회원의 ${objectOf(labels.join(', '))} 읽었습니다.`,
      impact: `${bypass} ${whoOf(exposed) === '비회원' ? '로그인하지 않은 누구나' : '가입한 누구나'} 다른 사람의 개인정보를 모두 가져갈 수 있습니다.` }
  if (inserts.length > 0)
    return { ...base, severity: 'medium', title: `${whoOf(inserts)}이 ${name} 뷰로 ${short(inserts[0]!.view!.base!)}에 다른 회원 명의로 데이터를 추가했습니다.`,
      impact: `${bypass} 다른 사람이 쓴 것처럼 데이터를 꾸며 낼 수 있습니다.` }
  return review('rls/view', view, `${whoOf(allowed)}이 ${name} 뷰로 원본 테이블에서는 막힌 데이터를 읽을 수 있습니다.`,
    '읽힌 값 중에 민감한 정보는 찾지 못했습니다. 공개 이름이나 통계처럼 공개할 데이터라면 정상입니다. 아니라면 막아야 합니다.', guidance, attacks)
}

/** 심한 것부터 */
export function sortFindings(findings: Finding[]): Finding[] {
  return findings.toSorted((a, b) =>
    STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
    SEVERITY_ORDER.indexOf(a.severity ?? 'low') - SEVERITY_ORDER.indexOf(b.severity ?? 'low'))
}

const short = (name: string) => name.replace(/^public\./, '')

function unknownReason(table: string, { failures, seedFailed }: JudgeInput): string | undefined {
  const failure = failures.find((f) => f.scope === 'all' || (typeof f.scope === 'object' && 'tables' in f.scope && f.scope.tables.includes(table)))
  if (failure) return describeFailure(failure)
  const seedReason = seedFailed.get(table)
  return seedReason && `테스트 데이터를 만들지 못했습니다: ${seedReason}`
}

const describeFailure = (failure: MigrationFailure) =>
  `${failure.file} ${failure.line}번째 줄의 SQL을 실행하지 못했습니다: ${failure.message}`

function inconclusive(rule: AccessRule, table: string, reason: string, evidence: AttackResult[] = []): Finding {
  return {
    id: `${rule}:${table}`, ruleId: rule, status: 'inconclusive', impact: reason, evidence: asEvidence(evidence),
    title: `${short(table)}의 ${RULE_LABEL[rule]} 권한을 판정하지 못했습니다.`,
  }
}

function review(ruleId: string, target: string, title: string, impact: string, guidance: string, attacks: AttackResult[] = []): Finding {
  return { id: `${ruleId}:${target}`, ruleId, status: 'needs_review', severity: 'low', title, impact, evidence: asEvidence(attacks), fix: { guidance } }
}

const asEvidence = (attacks: AttackResult[]): Finding['evidence'] => attacks.map((result) => ({ kind: 'attack', result }))

function policyFindings(table: TableInfo, attacks: AttackResult[]): Finding[] {
  const name = short(table.name)
  const broken = attacks.filter((a) => a.outcome === 'error' && (a.code === '42P17' || (a.actor === 'userA' && a.code?.startsWith('42'))))
  if (broken.length > 0)
    return [review('rls/policy-error', table.name, `${name}의 접근 정책이 오류를 일으켜 앱이 동작하지 않을 수 있습니다.`,
      `데이터 노출이 아니라 기능 장애입니다. 본인도 데이터를 쓰지 못할 수 있습니다: ${broken[0]!.message}`,
      '정책이 자기 테이블을 다시 조회하는지, 필요한 권한이 있는지 확인하세요.', broken)]
  if (table.rlsEnabled && table.policies.length === 0)
    return [review('rls/no-policy', table.name, `${name}에는 정책이 없어 아무도 접근할 수 없습니다.`,
      '데이터 노출이 아니라 기능 장애 가능성입니다. 서버의 관리자 키로만 쓰는 테이블이라면 정상입니다.',
      '앱에서 직접 읽거나 쓰는 테이블이라면 소유자 정책을 추가하세요.')]
  return []
}

function judgeAccess(rule: AccessRule, table: TableInfo, all: AttackResult[], input: JudgeInput): Finding {
  const operations: readonly Operation[] = RULE_OPERATIONS[rule]
  const attacks = all.filter((a) => operations.includes(a.operation))
  const hostile = attacks.filter((a) => a.actor !== 'userA' && !a.roster)
  const rosters = [...new Set(attacks.filter((a) => a.actor === 'userB' && a.roster && !a.joined).map((a) => `${short(a.roster!)}${rolesOf([a])}`))]
  const joiners = [...new Set(attacks.flatMap((a) => (a.roster && a.joined ? [`${describeJoin(a.joined, ['추가한', '바꾼'])} 회원`] : [])))]
  const allowed = hostile.filter((a) => a.outcome === 'allowed' && !a.blind && !a.condition)
  // 당사자가 여럿이면 주인을 하나로 정하지 못해도 남의 데이터인 것은 안다.
  const known = table.owner !== null || partiesOf(table, input.catalog.tables).length > 1
  const name = short(table.name)
  const base = { id: `${rule}:${table.name}`, ruleId: rule, evidence: asEvidence(attacks) }

  if (allowed.length > 0 && !(rule === 'rls/read' && input.publicTables.has(table.name))) {
    const placed = allowed.every((a) => a.elsewhere) ? allowed[0]!.elsewhere : undefined
    const claims = allowed.every((a) => a.metadata || a.promoted || a.joined) ? describeChange(allowed) : undefined
    const by = claims ? ` ${claims}` : ''
    const because = claims ? `${describeCause(allowed)} ` : placed ? describePlace(placed) : ''
    const member = placed ? `다른 ${short(placed.organization)}에 속한 회원` : '다른 회원'
    const who = allowed.some((a) => a.actor === 'anon') ? '비회원' : member
    if (rule === 'rls/read') {
      const exposed = allowed.map((a) => ({ attack: a, labels: labelsOf(a) })).filter(({ labels }) => labels.length > 0)
      const worst = exposed.find(({ attack }) => attack.actor === 'anon') ?? exposed[0]
      if (known && worst) {
        const reader = worst.attack.actor === 'anon' ? '비회원' : member
        const amount = worst.attack.owners ? `회원 ${worst.attack.owners}명의` : `데이터 ${worst.attack.affectedRows}건의`
        return { ...base, status: 'reproduced', severity: 'high',
          title: `${reader}이${by} ${name}에서 ${amount} ${objectOf(worst.labels.join(', '))} 읽었습니다.`,
          impact: `${because}${reader === '비회원' ? '로그인하지 않은 누구나' : placed ? '그런 회원은 누구나' : '가입한 누구나'} 다른 사람의 개인정보를 모두 가져갈 수 있습니다.` }
      }
      if (claims) return trusting(base, name, '읽을', allowed)
      return { ...base, status: 'needs_review', severity: 'low', title: `${who}이 ${name}의 데이터를 읽을 수 있습니다.`,
        impact: placed ? `${because}의도한 것이 아니라면 막아야 합니다.` : '게시글이나 상품처럼 공개할 데이터라면 정상입니다. 아니라면 막아야 합니다.',
        fix: { guidance: '공개할 데이터라면 "공개 의도"로 지정하세요. 아니라면 읽기 정책에 소유자 조건을 추가하세요.' } }
    }
    if (!known && claims) return trusting(base, name, rule === 'rls/insert' ? '추가할' : '바꿀', allowed)
    if (!known)
      return { ...base, status: 'needs_review', severity: 'low', title: `${who}이 ${name}의 데이터를 ${rule === 'rls/insert' ? '추가할' : '바꿀'} 수 있습니다.`,
        impact: because + '행의 소유자를 알 수 없어 의도한 동작인지 판단하지 못했습니다.',
        fix: { guidance: '누가 이 데이터를 바꿀 수 있어야 하는지 정하고, 정책에 그 조건을 넣으세요.' } }
    const mate = allowed.every((a) => a.roommate) ? allowed[0]!.roommate : undefined
    if (mate)
      return { ...base, status: 'reproduced', severity: 'medium', title: `${mate.own ? `회원이 자기 ${objectOf(short(mate.parent!))} 가리키며` : mate.parent ? `같은 ${short(mate.parent)}에 있는 회원이` : '상대 회원이'} ${name}에 다른 회원 이름으로 데이터를 추가했습니다.`,
        impact: `추가 정책이 ${mate.column} 컬럼을 확인하지 않아, 다른 회원이 하지 않은 말을 한 것처럼 꾸며 낼 수 있습니다.` }
    if (rule === 'rls/insert')
      return { ...base, status: 'reproduced', severity: 'medium', title: `${who}이${by} ${name}에 다른 회원 명의로 데이터를 추가했습니다.`,
        impact: because + '다른 사람이 쓴 것처럼 데이터를 꾸며 낼 수 있습니다.' }
    const verbs = [allowed.some((a) => a.operation === 'update') && '수정', allowed.some((a) => a.operation === 'delete') && '삭제']
    return { ...base, status: 'reproduced', severity: 'high', title: `${who}이${by} ${name}에서 다른 회원의 데이터를 ${verbs.filter(Boolean).join('·')}했습니다.`,
      impact: because + '다른 사람의 데이터를 망가뜨리거나 없앨 수 있습니다.' }
  }

  if (allowed.length === 0 && hostile.some((a) => a.blind) && !hostile.some((a) => a.condition))
    return { ...base, status: 'needs_review', severity: 'low', title: `${name}의 수정·삭제 정책이 소유자를 확인하지 않습니다.`,
      impact: '조건 없는 요청으로는 다른 회원의 데이터가 바뀝니다. Supabase API는 기본 설정에서 이런 요청을 막습니다.',
      fix: { guidance: '수정·삭제 정책에도 소유자 조건을 추가하세요.' } }

  const blocked = hostile.every((a) => /^permission denied|권한이 없습니다/.test(a.message ?? ''))
  const isPublicRead = rule === 'rls/read' && input.publicTables.has(table.name)
  const conditional = isPublicRead ? undefined : hostile.find((a) => a.condition)
  const untested = !isPublicRead && !blocked &&
    table.rlsEnabled && table.policies.every((policy) => policy.permissive)
    ? operations.flatMap((operation) => policiesFor(table, operation).flatMap((policy) => openBranches(table, policy, operation)))[0]?.clause
    : undefined
  const parentUntested = !isPublicRead && !blocked && table.rlsEnabled && table.policies.every((policy) => policy.permissive) ? hostile.find((a) => a.untested)?.untested : undefined
  if (allowed.length === 0 && (conditional || untested || parentUntested)) {
    const verb = RULE_LABEL[rule]
    return { ...base, status: 'needs_review', severity: conditional && (rule !== 'rls/read' || conditional.metadata || conditional.promoted || conditional.joined) ? 'high' : 'low',
      title: conditional ? `특정 상태의 ${name} 데이터는 다른 사람도 ${verb}할 수 있습니다.` : `${name}의 ${verb} 정책이 소유자를 확인하지 않습니다.`,
      impact: `${conditional?.metadata || conditional?.promoted || conditional?.joined ? `${describeCause([conditional])} 회원이 ${describeChange([conditional])} 접근했습니다. ` : ''}${conditional ? '이 조건을 만족하는 행에 접근했습니다' : '이 조건을 만족하는 행으로는 시험하지 못했습니다'}: ${conditional?.condition ?? untested ?? parentUntested}`,
      fix: { guidance: '이 조건의 데이터를 다른 사람이 다뤄도 되는지 확인하세요. 아니라면 정책에 소유자 조건을 추가하세요.' } }
  }

  if (allowed.length === 0 && !isPublicRead && !blocked && table.rlsEnabled && operations.some((operation) => {
    const { trusts, complete } = metadataClaims(table, operation, input.catalog.metadataFunctions)
    return trusts && !complete
  }))
    return { ...base, status: 'needs_review', severity: 'medium', title: `${name}의 ${RULE_LABEL[rule]} 정책이 회원이 바꿀 수 있는 값을 믿습니다.`,
      impact: 'user_metadata는 회원이 스스로 바꿀 수 있습니다. 어떤 값을 넣어야 열리는지 알 수 없어 다 시험하지 못했습니다.', fix: { guidance: USE_APP_METADATA } }

  const untestedColumns = input.promotions && allowed.length === 0 && !isPublicRead && !blocked && table.rlsEnabled
    ? operations.flatMap((operation) => untestedPrivileges(table, operation, input.catalog, input.promotions!))[0] : undefined
  if (untestedColumns)
    return { ...base, status: 'needs_review', severity: 'medium', title: `${name}의 ${RULE_LABEL[rule]} 정책이 회원이 바꿀 수 있는 값을 믿습니다.`,
      impact: `회원은 자기 ${short(untestedColumns.table)} 행의 ${untestedColumns.columns.join(', ')} 값을 스스로 바꿀 수 있습니다. 어떤 값을 넣어야 열리는지 알 수 없어 다 시험하지 못했습니다.`,
      fix: { guidance: LOCK_COLUMN } }

  const error = hostile.find((a) => a.outcome === 'error')
  if (allowed.length === 0 && error)
    return inconclusive(rule, table.name, `공격 시도가 접근 제한과 다른 이유로 실패했습니다: ${error.message}`, attacks)
  const around = allowed.length > 0 ? [] : [...new Set(input.attacks.filter((a) => a.routine?.base === table.name && !a.routine.weak && a.actor !== 'userA' && a.outcome === 'allowed' && operations.includes(a.operation)).map((a) => short(a.table)))]
  if (around.length > 0)
    return { ...base, status: 'passed', title: `${objectOf(name)} 직접 ${rule === 'rls/read' ? '읽는' : '수정·삭제하는'} 것은 막았지만, ${around.join(', ')} 함수로는 할 수 있습니다.`,
      impact: `테이블의 접근 정책에서는 문제가 나오지 않았습니다. ${around.join(', ')} 함수를 고치세요.` }
  return { ...base, status: 'passed',
    title: allowed.length > 0 ? `${name}의 읽기는 공개 의도로 지정했습니다.` : `${name}에서 다른 사람의 ${RULE_LABEL[rule]} 시도를 막았습니다.`,
    impact: rosters.length + joiners.length > 0 ? `다만 ${[...(rosters.length > 0 ? [`${rosters.join(', ')} 명단에 있는 회원`] : []), ...joiners].join('과 ')}은 접근할 수 있습니다.` : '이 점검에서는 문제가 나오지 않았습니다.' }
}

const USE_APP_METADATA = '회원이 바꿀 수 없는 app_metadata나 권한 테이블로 확인하세요. app_metadata는 서버에서만 바꿀 수 있습니다.'

const LOCK_COLUMN = '권한을 정하는 컬럼은 회원이 고치지 못하게 하고, 서버에서만 바꾸세요. 회원이 바꿔도 되는 값이라면 그대로 두어도 됩니다.'

function trusting(base: Pick<Finding, 'id' | 'ruleId' | 'evidence'>, name: string, verb: string, attacks: AttackResult[]): Finding {
  return { ...base, status: 'needs_review', severity: 'high', title: `회원이 ${describeChange(attacks)} ${name}의 데이터를 ${verb} 수 있습니다.`,
    impact: '정책은 접근을 제한하려 하지만, 확인하는 값을 회원이 스스로 바꿀 수 있습니다.', fix: { guidance: attacks.some((a) => a.metadata) ? USE_APP_METADATA : attacks[0]!.joined ? guardJoin(attacks[0]!.joined) : LOCK_COLUMN } }
}

const describeValues = (all: Record<string, string | boolean>[]) =>
  [...new Set(all.flatMap((values) => Object.entries(values).map(([name, value]) => `${name}: ${value}`)))].join(', ')

/** 예: 자기 user_metadata를 바꿔(role: admin), 자기 profiles 행을 바꿔(role: admin) */
function describeChange(attacks: AttackResult[]): string {
  const metadata = attacks.flatMap((a) => (a.metadata ? [a.metadata] : []))
  const promoted = attacks.flatMap((a) => a.promoted ?? [])
  return [
    ...(metadata.length > 0 ? [`자기 user_metadata를 바꿔(${describeValues(metadata)})`] : []),
    ...[...new Set(promoted.map((p) => p.table))].map((table) => {
      const same = promoted.filter((p) => p.table === table)
      return `자기 ${short(table)} 행을 ${same[0]!.by === 'insert' ? '추가해' : '바꿔'}(${describeValues(same.map((p) => p.values))})`
    }),
    ...new Set(attacks.flatMap(({ joined }) => (joined ? [`${describeJoin(joined)}(${describeValues([joined.values])})`] : []))),
  ].join(' 또는 ')
}

function describeCause(attacks: AttackResult[]): string {
  const promoted = attacks.flatMap((a) => a.promoted ?? [])
  const causes = [
    ...(attacks.some((a) => a.metadata) ? ['user_metadata'] : []),
    ...[...new Set(promoted.map((p) => p.table))].map((table) =>
      `${short(table)}의 ${[...new Set(promoted.filter((p) => p.table === table).flatMap((p) => Object.keys(p.values)))].join(', ')} 값`),
  ]
  const joined = attacks.find((a) => a.joined)?.joined
  return [
    causes.length > 0 && `${causes.join('와 ')}${causes.at(-1)!.endsWith('값') ? '은' : '는'} 회원이 스스로 바꿀 수 있습니다.`,
    joined && `회원이 ${objectOf(short(joined.parent))} 마음대로 골라 ${joined.by === 'insert' ? `자기 ${short(joined.table)} 행을 추가` : `자기 ${short(joined.table)} 행을 수정`}하면서 ${Object.keys(joined.values).join(', ')} 값까지 정할 수 있습니다.${needsId(joined)}`,
  ].filter(Boolean).join(' ')
}

const describeJoin = ({ table, column, by }: NonNullable<AttackResult['joined']>, [added, moved] = ['추가해', '바꿔']) =>
  `자기 ${short(table)} 행${by === 'insert' ? `을 ${added}` : `의 ${column} 값을 ${moved}`}`

const needsId = ({ parent, visible }: NonNullable<AttackResult['joined']>) =>
  visible ? '' : ` 다만 회원에게 ${short(parent)} 목록이 보이지 않아 들어갈 곳의 id를 알아야 합니다. id는 주소나 공유 링크로 알려질 수 있습니다.`

/** 예: (role: admin) */
function rolesOf(attacks: AttackResult[]): string {
  const values = describeValues(attacks.flatMap((a) => (a.elsewhere ? [a.elsewhere.values] : [])))
  return values && `(${values})`
}

const describePlace = ({ table, organization, column, values }: NonNullable<AttackResult['elsewhere']>) =>
  `${short(table)}에 다른 ${short(organization)}의 회원으로 있는 사람도 접근했습니다${Object.keys(values).length > 0 ? `(${describeValues([values])})` : ''}. 정책이 ${column} 값을 제대로 비교하지 않습니다. `

/** 권한 명단에 있을 때만 남의 데이터에 접근할 수 있었던 테이블을 명단별로 알린다. */
function rosterFindings({ catalog, attacks }: JudgeInput): Finding[] {
  return catalog.tables.flatMap(({ name }) => {
    const inside = attacks.filter((a) => a.actor === 'userB' && a.roster === name && !a.joined)
    if (inside.length === 0) return []
    const tables = [...new Set(inside.map((a) => short(a.table)))]
    const other = inside.find((a) => a.elsewhere)?.elsewhere
    if (other)
      return [review('rls/roster', name, `${short(name)}에 있는 회원은 다른 ${short(other.organization)}의 데이터에도 접근할 수 있습니다.`,
        `모든 ${short(other.organization)}의 데이터를 보는 관리자라면 정상입니다. 접근한 회원: ${short(name)}에 있는 회원${rolesOf(inside)}. 접근할 수 있었던 테이블: ${tables.join(', ')}`,
        `자기 ${short(other.organization)}의 데이터만 봐야 한다면, 정책에서 ${short(name)}의 ${other.column} 값을 데이터의 값과 비교하세요.`, inside)]
    return [review('rls/roster', name, `${short(name)} 명단에 있는 회원은 다른 사람의 데이터에 접근할 수 있습니다.`,
      `관리자 명단이라면 정상입니다. 접근할 수 있었던 테이블: ${tables.join(', ')}`,
      '누가 이 명단에 들어갈 수 있는지 확인하세요. 일반 회원도 들어간다면 정책에 소유자 조건을 추가하세요.', inside)]
  })
}

const OPERATION_LABEL: Record<Operation, string> = { select: '읽기', insert: '추가', update: '수정', delete: '삭제' }

/** 스스로 들어가기만 하면 남의 데이터에 접근할 수 있었던 구성원 테이블을 알린다. 공개 모임과는 구분하지 못한다. */
function joinFindings({ catalog, attacks, publicTables }: JudgeInput): Finding[] {
  return catalog.tables.flatMap(({ name }) => {
    const inside = attacks.filter((a) => a.roster === name && a.joined && !(a.operation === 'select' && publicTables.has(a.table)))
    const joined = inside[0]?.joined
    if (!joined) return []
    const parent = short(joined.parent)
    const opened = [...Map.groupBy(inside, (a) => a.table)].map(([table, all]) => `${short(table)}(${[...new Set(all.map((a) => OPERATION_LABEL[a.operation]))].join(', ')})`)
    const harmful = inside.some((a) => a.operation !== 'select' || labelsOf(a).length > 0)
    return [{ ...review('rls/join', name, `회원이 ${describeJoin(joined, ['추가하면', '바꾸면'])} 다른 ${parent}의 데이터에 접근할 수 있습니다.`,
      `공개 모임이나 수강 신청처럼 누구나 들어와도 된다면 정상입니다. 그 뒤 접근할 수 있었던 테이블: ${opened.join(', ')}.${needsId(joined)}`,
      `아무나 들어오면 안 된다면 막아야 합니다. ${guardJoin(joined)}`, inside), severity: harmful ? 'high' as const : 'medium' as const }]
  })
}

const labelsOf = (attack: AttackResult) =>
  [...new Set((attack.columns ?? []).map(sensitiveLabel).filter((label) => label !== null))]

function objectOf(noun: string): string {
  const code = noun.charCodeAt(noun.length - 1) - 0xac00
  return `${noun}${code >= 0 && code < 11172 && code % 28 > 0 ? '을' : '를'}`
}
