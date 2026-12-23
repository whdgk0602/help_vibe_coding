import { comparesOwner, type Policy, type TableInfo } from './catalog'
import { RULE_OPERATIONS } from './judge'
import { ident, tableSql } from './sql'
import type { AttackResult, Finding, Operation } from './types'

const ALL: Operation[] = ['select', 'insert', 'update', 'delete']

/** 이 작업을 허용하면서 소유자를 확인하지 않는 정책 */
export function broadPolicies(table: TableInfo, operation: Operation): Policy[] {
  const owner = table.owner?.column
  return table.policies.filter((policy) => {
    if (!policy.permissive || (policy.command !== operation && policy.command !== 'all')) return false
    const clause = operation === 'insert' ? (policy.check ?? policy.using) : policy.using
    return !owner || !comparesOwner(clause, owner)
  })
}

/** 재현된 문제만 고치는 SQL을 만든다. 소유자가 확실하지 않으면 안내만 한다. */
export function buildFix(table: TableInfo, findings: Finding[], attacks: AttackResult[]): { sql?: string; guidance: string } {
  const owner = table.owner
  if (!owner) return { guidance: '행의 소유자를 나타내는 컬럼을 찾지 못했습니다. 소유자 컬럼을 정한 뒤 정책에 조건을 넣으세요.' }
  if (owner.source === 'name')
    return { guidance: `이름만 보고 ${owner.column} 컬럼을 소유자로 추측했습니다. 맞다면 auth.users를 참조하는 외래 키를 추가하고 다시 점검하세요.` }

  const reproduced = findings
    .filter((f) => f.status === 'reproduced' && f.id.endsWith(`:${table.name}`))
    .flatMap((f): readonly Operation[] => RULE_OPERATIONS[f.ruleId as keyof typeof RULE_OPERATIONS] ?? [])
  const dropped = new Set(reproduced.flatMap((operation) => broadPolicies(table, operation)))
  // RLS를 켜거나 "for all" 정책을 지우면 나머지 작업도 막히므로 함께 다시 만든다.
  const rebuildAll = !table.rlsEnabled || [...dropped].some((policy) => policy.command === 'all')
  const operations = ALL.filter((operation) => rebuildAll || reproduced.includes(operation))
  const keepPublicRead = !reproduced.includes('select') &&
    attacks.some((a) => a.table === table.name && a.actor !== 'userA' && a.operation === 'select' && a.outcome === 'allowed')

  const target = tableSql(table.name)
  const shortName = table.name.slice(table.name.indexOf('.') + 1)
  const isUuid = table.columns.find((column) => column.name === owner.column)?.type === 'uuid'
  const mine = `(select auth.uid())${isUuid ? '' : '::text'} = ${ident(owner.column)}`
  const lines = [...dropped].map((policy) => `drop policy if exists ${ident(policy.name)} on ${target};`)
  if (!table.rlsEnabled) lines.unshift(`alter table ${target} enable row level security;`)

  for (const operation of operations) {
    const publicRead = operation === 'select' && keepPublicRead
    const name = ident(`${shortName}_${operation}_${publicRead ? 'public' : 'own'}`)
    const clauses = publicRead ? 'using (true)'
      : operation === 'insert' ? `with check (${mine})`
      : operation === 'update' ? `using (${mine})\n  with check (${mine})`
      : `using (${mine})`
    lines.push(`drop policy if exists ${name} on ${target};`,
      `create policy ${name} on ${target}\n  for ${operation} to ${publicRead ? 'anon, authenticated' : 'authenticated'}\n  ${clauses};`)
  }
  return {
    sql: lines.join('\n'),
    guidance: `${owner.column} 컬럼의 회원 본인만 접근하도록 바꿉니다.${keepPublicRead ? ' 지금처럼 누구나 읽을 수 있는 상태는 유지합니다.' : ''} 다른 회원에게 보여야 하는 테이블이라면 적용 전에 확인하세요.`,
  }
}
