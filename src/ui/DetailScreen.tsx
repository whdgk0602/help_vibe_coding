import { useEffect, useRef, useState } from 'react'
import { RULE_OPERATIONS } from '../core/rls/judge'
import { type Actor, type AttackResult, type Finding, type Operation } from '../core/rls/types'
import { type ResultState, verificationOf } from '../flow/state'
import styles from './DetailScreen.module.css'
import { ACTOR_LABEL, DISCLAIMER, failureReasons, OPERATION_LABEL, outcomeLabel, SEVERITY_LABEL } from './labels'
import { type PersonRow, PerspectiveSwitch, PerspectiveTable } from './PerspectiveTable'
import { StatusBadge } from './StatusBadge'

interface Props {
  finding: Finding
  state: ResultState
  drafts: Record<string, string>
  onEdit: (table: string, sql: string) => void
  onVerify: (table: string, sql: string) => void
  onTogglePublic: (table: string) => void
}

export function DetailScreen({ finding, state, drafts, onEdit, onVerify, onTogglePublic }: Props) {
  const [viewer, setViewer] = useState<Actor>('anon')
  const [copied, setCopied] = useState<'yes' | 'no'>()
  const table = finding.id.slice(finding.ruleId.length + 1)
  const operations: readonly Operation[] = RULE_OPERATIONS[finding.ruleId as keyof typeof RULE_OPERATIONS] ?? []
  const before = state.scan.attacks.filter((a) => a.table === table)
  const sql = drafts[table] ?? finding.fix?.sql
  const verification = verificationOf(state.verifications, table, sql)
  const busy = state.rescanning || Object.values(state.verifications).some((v) => v.status === 'running')
  const verified = verification?.status === 'done' ? verification.result : undefined
  const running = verification?.status === 'running'
  const code = finding.evidence.find((e) => e.kind === 'code')
  const isRead = finding.ruleId === 'rls/read' && before.length > 0 && finding.status !== 'inconclusive'
  const isPublic = state.publicTables.includes(table)
  const mayBePublic = finding.status !== 'reproduced'
  const people = isRead ? toPeople(before) : undefined
  const peopleAfter = isRead && verified ? toPeople([...before, ...verified.after]) : undefined
  const rosters = [...new Set((verified?.after ?? []).filter((a) => a.actor === 'userB' && a.roster).map((a) => a.roster!.replace('public.', '')))]
  const reasons = verified ? failureReasons(verified, before) : []

  // 결과는 버튼 아래에 생긴다. 버튼과 결과가 함께 보이게 옮긴다.
  const actions = useRef<HTMLDivElement>(null)
  const shown = useRef(verified)
  useEffect(() => {
    if (verified && verified !== shown.current)
      actions.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    shown.current = verified
  }, [verified])

  const copy = () => navigator.clipboard.writeText(sql!).then(() => setCopied('yes'), () => setCopied('no'))

  return (
    <article className={styles.screen}>
      <div className={styles.head}>
        <button onClick={() => history.back()}>결과로 돌아가기</button>
        <h1 tabIndex={-1}>{finding.title}</h1>
        <p className={styles.status}>
          <StatusBadge status={finding.status} />
          {finding.severity && <span>{SEVERITY_LABEL[finding.severity]}</span>}
        </p>
        <p className={styles.lead}>{finding.impact}</p>
        {finding.note && <p className={styles.quiet}>{finding.note}</p>}
      </div>

      {people && (
        <section className={styles.panel} aria-labelledby="view-title">
          <h2 id="view-title">누구의 눈에 무엇이 보였을까요?</h2>
          <PerspectiveSwitch value={viewer} onChange={setViewer} />
          <PerspectiveTable caption="수정 전" {...people} viewer={viewer} visible={visibleTo(before, viewer)} mayBePublic={mayBePublic} />
          <p className={styles.quiet}>연습용 DB에 만든 가짜 회원 두 명의 데이터입니다.</p>
          {(isPublic || finding.status !== 'passed') && (
            <label className={styles.check}>
              <input type="checkbox" checked={isPublic} aria-disabled={busy} onChange={() => { if (!busy) onTogglePublic(table) }} />
              누구나 봐도 되는 데이터예요
            </label>
          )}
          <p className={styles.quiet} aria-live="polite">{state.rescanning ? '공개 설정을 반영해 다시 점검하는 중입니다.' : ''}</p>
          {state.error && <p role="alert">{state.error}</p>}
        </section>
      )}

      {operations.length > 0 && before.length > 0 && (
        <section className={styles.section}>
          <Attempts caption="시도한 일과 결과" operations={operations} before={before} />
        </section>
      )}

      {code?.kind === 'code' && (
        <section className={styles.section} aria-labelledby="cause-title">
          <h2 id="cause-title">{finding.ruleId.startsWith('rls/') ? '원인이 된 SQL' : '근거가 된 코드'}</h2>
          {finding.location && <p className={styles.quiet}>{finding.location.file} {finding.location.line}번째 줄</p>}
          <pre className={styles.code}>{code.excerpt}</pre>
        </section>
      )}

      {finding.fix && (
        <section className={styles.section} aria-labelledby="fix-title">
          <h2 id="fix-title">고치는 방법</h2>
          <p className={styles.lead}>{finding.fix.guidance}</p>
          {finding.fix.sql !== undefined && sql !== undefined && (
            <>
              <textarea className={styles.editor} aria-label="수정 SQL" spellCheck={false} rows={Math.min(24, Math.max(6, sql.split('\n').length + 1))} readOnly={running} value={sql}
                onChange={(event) => { setCopied(undefined); onEdit(table, event.target.value) }} />
              <div ref={actions} className={styles.actions}>
                <button data-primary aria-disabled={busy} onClick={() => { if (!busy) onVerify(table, sql) }}>
                  {running ? '다시 공격하는 중…' : '수정 적용 후 다시 공격하기'}
                </button>
                <button onClick={copy}>복사</button>
                <span aria-live="polite">{copied === 'yes' ? '복사했습니다.' : copied === 'no' ? '복사하지 못했습니다. SQL을 직접 선택해 복사하세요.' : ''}</span>
              </div>
              <div role="status" className={styles.outcome}>
                {verified?.fixed && <p className={styles.fixed}><strong>타인의 접근을 막았고, 본인은 그대로 쓸 수 있습니다.</strong></p>}
                {verified && !verified.fixed && (
                  <div className={styles.notFixed}>
                    <strong>아직 고쳐지지 않았습니다.</strong>
                    <ul>{reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                  </div>
                )}
                {verification?.status === 'error' && <p className={styles.notFixed}>{verification.message}</p>}
              </div>
              {verified && !verified.error && (
                <section className={styles.panel} aria-label="다시 공격한 결과">
                  {people && peopleAfter && (
                    <>
                      <PerspectiveSwitch value={viewer} onChange={setViewer} />
                      <PerspectiveTable caption="수정 후" {...peopleAfter} columns={people.columns} viewer={viewer} visible={visibleTo(verified.after, viewer)} mayBePublic={mayBePublic} animate />
                    </>
                  )}
                  <Attempts caption="수정 전후 비교" operations={operations} before={before} after={verified.after} />
                  {rosters.length > 0 && <p>{rosters.join(', ')} 명단에 있는 회원은 여전히 접근할 수 있습니다.</p>}
                  <p className={styles.quiet}>비회원, 다른 회원, 본인으로만 시험했습니다. 관리자나 팀원의 접근은 앱에서 따로 확인하세요.</p>
                </section>
              )}
            </>
          )}
        </section>
      )}
      <p className={styles.quiet}>{DISCLAIMER}</p>
    </article>
  )
}

function Attempts({ caption, operations, before, after }: { caption: string; operations: readonly Operation[]; before: AttackResult[]; after?: AttackResult[] }) {
  const cell = (results: AttackResult[], actor: Actor, operation: Operation) => {
    const matches = results.filter((a) => a.actor === actor && a.operation === operation && !a.blind && (actor === 'userA' || !a.roster))
    const result = matches.find((a) => a.outcome === 'allowed') ?? matches[0]
    if (!result) return <td>시도 안 함</td>
    const good = (result.outcome === 'allowed') === (actor === 'userA')
    return <td className={result.outcome === 'error' ? undefined : good ? styles.good : styles.bad}>{outcomeLabel(result)}</td>
  }
  return (
    <table className={styles.attempts}>
      <caption>{caption}</caption>
      <thead><tr><th scope="col">누가</th><th scope="col">무엇을</th><th scope="col">{after ? '수정 전' : '결과'}</th>{after && <th scope="col">수정 후</th>}</tr></thead>
      <tbody>
        {(['anon', 'userB', 'userA'] as const).flatMap((actor) => operations.map((operation) => (
          <tr key={`${actor}-${operation}`}>
            <th scope="row">{ACTOR_LABEL[actor]}</th>
            <td>{actor === 'userA' ? '내 데이터' : '남의 데이터'} {OPERATION_LABEL[operation]}</td>
            {cell(before, actor, operation)}
            {after && cell(after, actor, operation)}
          </tr>
        )))}
      </tbody>
    </table>
  )
}

type Row = NonNullable<AttackResult['rows']>[number]

/** 재검증은 새 DB에서 하므로 매번 달라지는 값은 빼고 같은 행인지 본다. 테스트 회원의 행은 엔진이 알려준다. */
const TIME = /^\d{4}-\d\d-\d\d[ T]\d\d:/
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const varies = (value: string | null | undefined) => TIME.test(value ?? '') || UUID.test(value ?? '')
const contentKey = (row: Row) => JSON.stringify(Object.entries(row).filter(([, value]) => !varies(value)))

/** 이 사람이 실제로 읽은 행 */
const visibleTo = (attacks: AttackResult[], actor: Actor): Map<string, Row> => new Map(attacks
  .filter((a) => a.actor === actor && a.operation === 'select' && (actor === 'userA' || !a.roster))
  .flatMap((a) => (a.rows ?? []).map((row, i) => [a.who?.[i] ?? contentKey(row), row] as const)))

/** 누군가에게 한 번이라도 읽힌 행을 모두 모은다. */
function toPeople(attacks: AttackResult[]): { columns: string[]; rows: PersonRow[] } | undefined {
  const all = new Map((['anon', 'userB', 'userA'] as const).flatMap((actor) => [...visibleTo(attacks, actor)]))
  if (all.size === 0) return undefined
  const rows = [...all.values()]
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))]
  const readable = columns.filter((column) => !rows.some((row) => varies(row[column])))
  const owned = attacks.some((a) => a.owners !== undefined)
  const order = (key: string) => (key === 'userA' ? 0 : key === 'userB' ? 1 : 2)
  return {
    columns: (readable.length > 0 ? readable : columns).slice(0, 4),
    rows: [...all.keys()].sort((a, b) => order(a) - order(b)).map((key, i) => {
      const owner = owned && (key === 'userA' || key === 'userB') ? key : undefined
      return { key, owner, who: owner === 'userA' ? '회원 A' : owner === 'userB' ? '회원 B' : `행 ${i + 1}` }
    }),
  }
}
