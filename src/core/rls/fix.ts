import type { Policy, TableInfo } from './catalog'
import { RULE_OPERATIONS } from './judge'
import { calledFunctions, mentionsMetadata, type MetadataFunction, trustingPolicies } from './metadata'
import { clauseOf, openPolicies, policiesFor, rowCondition } from './policy'
import { ident, tableSql } from './sql'
import type { AttackResult, Finding, Operation } from './types'

const ALL: Operation[] = ['select', 'insert', 'update', 'delete']

/** user_metadata를 믿어 열린 정책은 확인하는 값만 바꾸고, 나머지 원인은 소유자 정책으로 바꾼다. */
export function buildFix(table: TableInfo, findings: Finding[], attacks: AttackResult[], functions: MetadataFunction[] = []): { sql?: string; guidance: string } {
  const open = attacks.filter((a) => a.table === table.name && a.actor !== 'userA' && a.outcome === 'allowed' && !a.blind && !a.condition && !a.roster)
  const tampered = open.filter((a) => a.metadata).map((a) => a.operation)
  if (tampered.length === 0) return ownerFix(table, findings, attacks)

  const policies = [...new Set(tampered.flatMap((operation) => trustingPolicies(table, operation, functions)))]
  const alters = policies.filter((policy) => [policy.using, policy.check].some((clause) => clause && mentionsMetadata(clause))).map((policy) => {
    const parts = [policy.using && `using (${appMetadata(policy.using)})`, policy.check && `with check (${appMetadata(policy.check)})`].filter(Boolean)
    return `alter policy ${ident(policy.name)} on ${tableSql(table.name)}\n  ${parts.join('\n  ')};`
  })
  const inside = [...new Set(policies.flatMap((policy) => calledFunctions(`${policy.using} ${policy.check}`, functions)).map(({ name }) => name))]
  const plain = new Set(open.filter((a) => !a.metadata).map((a) => a.operation))
  const others = findings.filter((f) => (RULE_OPERATIONS[f.ruleId as keyof typeof RULE_OPERATIONS] as readonly Operation[] | undefined)?.some((operation) => plain.has(operation)))
  const rest = others.some((f) => f.status === 'reproduced' && f.id.endsWith(`:${table.name}`)) ? ownerFix(table, others, attacks) : undefined
  const sql = [rest?.sql, ...alters].filter(Boolean).join('\n')
  return {
    ...(sql && { sql }),
    guidance: [
      rest?.guidance,
      alters.length > 0 && '회원이 바꿀 수 있는 user_metadata 대신 서버에서만 바꿀 수 있는 app_metadata를 확인하도록 바꿉니다.',
      inside.length > 0 && `정책이 부르는 ${inside.join(', ')} 함수가 user_metadata를 확인합니다. 함수 안에서 app_metadata(auth.users에서는 raw_app_meta_data)를 보도록 직접 고치세요.`,
      '권한이 있어야 하는 회원의 값은 서버에서 app_metadata로 옮기세요. 옮기기 전에는 그 회원도 접근할 수 없습니다.',
    ].filter(Boolean).join(' '),
  }
}

const appMetadata = (clause: string) => clause.replaceAll("'user_metadata'", "'app_metadata'").replaceAll("'{user_metadata", "'{app_metadata").replaceAll('raw_user_meta_data', 'raw_app_meta_data')

/**
 * 재현된 문제의 원인 정책만 소유자 정책으로 바꾸는 SQL을 만든다.
 * 재현되지 않은 작업의 허용 범위와 팀·관리자 정책은 그대로 둔다. 원인이나 소유자가 확실하지 않으면 안내만 한다.
 */
function ownerFix(table: TableInfo, findings: Finding[], attacks: AttackResult[]): { sql?: string; guidance: string } {
  const owner = table.owner
  if (!owner) return { guidance: '행의 소유자를 나타내는 컬럼을 찾지 못했습니다. 소유자 컬럼을 정한 뒤 정책에 조건을 넣으세요.' }
  if (owner.source === 'name')
    return { guidance: `이름만 보고 ${owner.column} 컬럼을 소유자로 추측했습니다. 맞다면 auth.users를 참조하는 외래 키를 추가하고 다시 점검하세요.` }
  if (owner.others)
    return { guidance: `${owner.column} 컬럼을 소유자로 추측했지만 ${owner.others.join(', ')} 컬럼의 회원도 이 데이터를 써야 할 수 있습니다. 누가 접근해야 하는지 정한 뒤 정책에 조건을 넣으세요.` }

  const reproduced = new Set(findings
    .filter((f) => f.status === 'reproduced' && f.id.endsWith(`:${table.name}`))
    .flatMap((f): readonly Operation[] => RULE_OPERATIONS[f.ruleId as keyof typeof RULE_OPERATIONS] ?? []))
  const dropped = [...new Set([...reproduced].flatMap((operation) => openPolicies(table, operation)))]
  if (table.rlsEnabled && dropped.length === 0) {
    const names = new Set([...reproduced].flatMap((operation) => policiesFor(table, operation)).map((policy) => `"${policy.name}"`))
    return { guidance: `원인 정책을 자동으로 고칠 수 없습니다. ${[...names].join(', ')} 정책에서 소유자가 아닌 사람도 통과하는 조건을 직접 확인하세요.` }
  }

  const target = tableSql(table.name)
  const shortName = table.name.slice(table.name.indexOf('.') + 1)
  const mine = ownerCheck(table)
  const lines: string[] = []
  const create = (operation: Operation, kind: string, roles: string, using: string | null, check: string | null) => {
    const name = ident(`${shortName}_${operation}_${kind}`)
    const clauses = [using && `using (${using})`, check && `with check (${check})`].filter(Boolean).join('\n  ')
    lines.push(`drop policy if exists ${name} on ${target};`, `create policy ${name} on ${target}\n  for ${operation} to ${roles}\n  ${clauses};`)
  }

  if (!table.rlsEnabled) lines.push(`alter table ${target} enable row level security;`)
  for (const policy of dropped) lines.push(`drop policy if exists ${ident(policy.name)} on ${target};`)

  const readers = attacks.filter((a) => a.table === table.name && a.operation === 'select' && a.outcome === 'allowed')
  const openReaders = [readers.some((a) => a.actor === 'anon') && 'anon', readers.some((a) => a.actor === 'userB') && 'authenticated'].filter(Boolean)
  let keepsOpenAccess = false

  for (const operation of ALL) {
    const sources = dropped.filter((policy) => policy.command === operation || policy.command === 'all')
    if (!reproduced.has(operation)) {
      sources.forEach((policy, index) => {
        keepsOpenAccess = true
        create(operation, `keep${index || ''}`, policy.roles.map(roleSql).join(', '), ...keptClauses(policy, operation))
      })
      if (!table.rlsEnabled && operation === 'select' && openReaders.length > 0) {
        keepsOpenAccess = true
        create(operation, 'keep', openReaders.join(', '), 'true', null)
        continue
      }
    }
    if (reproduced.has(operation) ? sources.length > 0 || !table.rlsEnabled : !table.rlsEnabled) {
      // "삭제되지 않은 행만" 같은 조건은 소유자 조건과 함께 남긴다.
      const conditions = sources.map((policy) => rowCondition(policy, operation))
      const extra = conditions.length > 0 && conditions.every((c) => c !== null) ? ` and (${conditions.join(' or ')})` : ''
      create(operation, 'own', 'authenticated', operation === 'insert' ? null : `${mine}${extra}`,
        operation === 'insert' ? `${mine}${extra}` : operation === 'update' ? mine : null)
    }
  }

  const replaced = dropped.length > 0 ? ` 바꾸는 정책: ${dropped.map((policy) => `"${policy.name}"`).join(', ')}.` : ''
  return {
    sql: lines.join('\n'),
    guidance: `${owner.column} 컬럼의 회원 본인만 접근하도록 바꿉니다.${replaced}${keepsOpenAccess ? ' 문제가 재현되지 않은 작업의 허용 범위는 그대로 둡니다.' : ''} 다른 회원에게 보여야 하는 테이블이라면 적용 전에 확인하세요.`,
  }
}

const roleSql = (role: string) => (role === 'public' ? 'public' : ident(role))

function keptClauses(policy: Policy, operation: Operation): [using: string | null, check: string | null] {
  if (operation === 'insert') return [null, clauseOf(policy, 'insert')]
  return [policy.using, operation === 'update' ? policy.check : null]
}

function ownerCheck(table: TableInfo): string {
  const { column, via } = table.owner!
  if (via) return `${ident(column)} in (select ${ident(via.column)} from ${tableSql(via.table)} where ${ident(via.owner)} = (select auth.uid()))`
  const isUuid = table.columns.find((c) => c.name === column)?.type === 'uuid'
  return `(select auth.uid())${isUuid ? '' : '::text'} = ${ident(column)}`
}
