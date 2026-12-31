import { useEffect, useRef, useState } from 'react'
import { operationsFor } from '../core/rls/judge'
import { type Actor, type AttackResult, type Finding, type Operation } from '../core/rls/types'
import { type ResultState, rostersOf, verificationOf } from '../flow/state'
import styles from './DetailScreen.module.css'
import { Icon, type IconName, Spinner } from './Icon'
import { ACTOR_LABEL, DISCLAIMER, failureReasons, OPERATION_LABEL, outcomeLabel, rosterNote, SEVERITY_LABEL, TESTED_ACTORS } from './labels'
import { Message } from './Message'
import { PerspectiveField, type PersonRow, type Side, SIDE_LABEL, SideSwitch } from './PerspectiveTable'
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
  const [side, setSide] = useState<Side>('after')
  const [copied, setCopied] = useState<'yes' | 'no'>()
  const table = finding.id.slice(finding.ruleId.length + 1)
  const before = state.scan.attacks.filter((a) => a.table === table)
  // 뷰와 함수는 고치거나 추가할 수 없는 것이 많아 시도한 작업만 보여준다.
  const operations = operationsFor(finding.ruleId).filter((operation) => (finding.ruleId !== 'rls/view' && finding.ruleId !== 'rls/definer') || before.some((a) => a.operation === operation))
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
  const rosters = rostersOf(verified?.after ?? [])
  const compared = verified && !verified.error ? verified : undefined
  const showsAfter = side === 'after' && compared !== undefined && peopleAfter !== undefined
  const attempted = operations.length > 0 && before.length > 0
  const hasEditor = finding.fix?.sql !== undefined && sql !== undefined

  // 결과는 시점 구역에 나온다. 시점 구역이 없으면 버튼 아래에 나온다. 보이지 않는 곳이면 그리로 옮긴다.
  const outcomeAt = useRef<HTMLElement>(null)
  const outcome = verification?.status === 'running' ? undefined : verification
  const shown = useRef(outcome)
  useEffect(() => {
    const top = outcomeAt.current?.getBoundingClientRect().top ?? 0
    if (outcome && outcome !== shown.current && (top < 0 || top > innerHeight / 2))
      outcomeAt.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    shown.current = outcome
  }, [outcome])

  const status = (
    <div role="status">
      {verified?.fixed && <Message tone="held" icon="own">타인의 접근을 막았고, 본인은 그대로 쓸 수 있습니다.</Message>}
      {verified && !verified.fixed && (
        <Message tone="breach" icon="leak">
          아직 고쳐지지 않았습니다.
          <ul>{failureReasons(verified, before).map((reason) => <li key={reason}>{reason}</li>)}</ul>
        </Message>
      )}
      {verification?.status === 'error' && <Message tone="breach" icon="leak">{verification.message}</Message>}
    </div>
  )

  const copy = () => navigator.clipboard.writeText(sql!).then(() => setCopied('yes'), () => setCopied('no'))

  const cause = code?.kind === 'code' && (
    <section className={styles.section} aria-labelledby="cause-title">
      <h2 id="cause-title">{finding.ruleId.startsWith('rls/') ? '원인이 된 SQL' : '근거가 된 코드'}</h2>
      <div className={styles.code}>
        {finding.location && <p>{finding.location.file} {finding.location.line}번째 줄</p>}
        <Code text={code.excerpt} from={finding.ruleId.startsWith('entry/') ? undefined : finding.location?.line} />
      </div>
    </section>
  )

  const fix = finding.fix && (
    <section className={styles.section} aria-labelledby="fix-title">
      <h2 id="fix-title">고치는 방법</h2>
      <p>{finding.fix.guidance}</p>
      {hasEditor && (
        <>
          <textarea className={styles.editor} aria-label="수정 SQL" spellCheck={false} rows={Math.min(24, Math.max(6, sql.split('\n').length + 1))} readOnly={running} value={sql}
            data-failed={verified?.error || verification?.status === 'error' ? '' : undefined}
            onChange={(event) => { setCopied(undefined); onEdit(table, event.target.value) }} />
          <div ref={people ? undefined : (node) => { outcomeAt.current = node }} className={styles.actions}>
            <button data-primary aria-disabled={busy} onClick={() => { if (!busy) { setSide('after'); onVerify(table, sql) } }}>
              {running && <Spinner />}{running ? '다시 공격하는 중…' : '수정 적용 후 다시 공격하기'}
            </button>
            <button onClick={copy}>복사</button>
            <span aria-live="polite">{copied === 'yes' ? '복사했습니다.' : copied === 'no' ? '복사하지 못했습니다. SQL을 직접 선택해 복사하세요.' : ''}</span>
          </div>
          {!people && status}
        </>
      )}
    </section>
  )

  return (
    <article className={styles.screen}>
      <div className={styles.head}>
        <p className={styles.status}>
          <StatusBadge status={finding.status} />
          {finding.severity && <span>{SEVERITY_LABEL[finding.severity]}</span>}
        </p>
        <h1 tabIndex={-1}>{finding.title}</h1>
        <p className={styles.lead}>{finding.impact}</p>
        {finding.note && <p className={styles.note}>{finding.note}</p>}
      </div>

      {people && (
        <PerspectiveField ref={outcomeAt} title="누구의 눈에 무엇이 보였을까요?" label={showsAfter ? '다시 공격한 결과' : undefined}
          app={state.project.name} caption={SIDE_LABEL[showsAfter ? 'after' : 'before']} columns={people.columns} long={people.long} rows={(peopleAfter ?? people).rows}
          viewer={viewer} onViewer={setViewer} visible={visibleTo(showsAfter ? compared.after : before, viewer)} mayBePublic={mayBePublic}
          controls={<>{compared && <SideSwitch value={side} onChange={setSide} />}{hasEditor && status}</>}>
          <p>연습용 DB에 만든 가짜 회원 두 명의 데이터입니다.</p>
          {(isPublic || finding.status !== 'passed') && (
            <label className={styles.check}>
              <input type="checkbox" checked={isPublic} aria-disabled={busy} onChange={() => { if (!busy) onTogglePublic(table) }} />
              누구나 봐도 되는 데이터예요
            </label>
          )}
          <p aria-live="polite">{state.rescanning ? '공개 설정을 반영해 다시 점검하는 중입니다.' : ''}</p>
          {state.error && <Message tone="breach" icon="warning" role="alert">{state.error}</Message>}
        </PerspectiveField>
      )}

      {(cause || fix || attempted) && (
        <div className={attempted || hasEditor ? styles.columns : styles.panel}>
          {(cause || fix) && (attempted || hasEditor ? <div className={styles.wide}>{cause}{fix}</div> : <>{cause}{fix}</>)}
          {attempted && (
            <div className={styles.narrow}>
              <Attempts caption={compared ? '수정 전후 비교' : '시도한 일과 결과'} operations={operations} before={before} after={compared?.after} />
              {rosters.length > 0 && <p>{rosterNote(rosters)}</p>}
              {compared && <p className={styles.note}>{TESTED_ACTORS}</p>}
            </div>
          )}
        </div>
      )}
      <p>{DISCLAIMER}</p>
    </article>
  )
}

/** 줄 번호는 화면에만 보이고 복사되지 않는다. 원인이 된 줄에 색을 깐다. */
function Code({ text, from }: { text: string; from?: number }) {
  const lines = text.split('\n')
  const conditions = lines.map((line) => /\b(using|with\s+check)\s*\(/i.test(line))
  return (
    <pre className={from === undefined ? styles.unnumbered : undefined}>
      {lines.map((line, i) => (
        <span key={i} data-line={from === undefined ? undefined : from + i} className={conditions.includes(true) ? (conditions[i] ? styles.marked : undefined) : i === 0 ? styles.marked : undefined}>{line}{'\n'}</span>
      ))}
    </pre>
  )
}

function Attempts({ caption, operations, before, after }: { caption: string; operations: readonly Operation[]; before: AttackResult[]; after?: AttackResult[] }) {
  const cell = (results: AttackResult[], actor: Actor, operation: Operation) => {
    const matches = results.filter((a) => a.actor === actor && a.operation === operation && !a.blind && (actor === 'userA' || !a.roster))
    const result = matches.find((a) => a.outcome === 'allowed') ?? matches[0]
    if (!result) return <td>시도 안 함</td>
    const good = (result.outcome === 'allowed') === (actor === 'userA')
    const icon: IconName = !good ? 'leak' : actor === 'userA' ? 'own' : 'hidden'
    if (result.outcome === 'error') return <td>{outcomeLabel(result)}</td>
    return <td><span className={good ? styles.good : styles.bad}><Icon name={icon} />{outcomeLabel(result)}</span></td>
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

/** 한글은 영문 두 글자 자리를 차지한다. */
const widthOf = (value: string | null | undefined) => (value ?? '').replace(/[^\x00-\x7f]/g, '  ').length

/** 누군가에게 한 번이라도 읽힌 행을 모두 모은다. */
function toPeople(attacks: AttackResult[]): { columns: string[]; rows: PersonRow[]; long: boolean } | undefined {
  const all = new Map((['anon', 'userB', 'userA'] as const).flatMap((actor) => [...visibleTo(attacks, actor)]))
  if (all.size === 0) return undefined
  const rows = [...all.values()]
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))]
  const readable = columns.filter((column) => !rows.some((row) => varies(row[column])))
  const owned = attacks.some((a) => a.owners !== undefined)
  const order = (key: string) => (key === 'userA' ? 0 : key === 'userB' ? 1 : 2)
  const shown = (readable.length > 0 ? readable : columns).slice(0, 4)
  return {
    columns: shown,
    // 360px에서 옆으로 놓을 수 있는 길이. 값은 붙임표에서도 줄을 바꾸지 않는다.
    long: rows.some((row) => shown.some((column) => widthOf(row[column]) > 16) || shown.reduce((sum, column) => sum + widthOf(row[column]), 0) > 20),
    rows: [...all.keys()].sort((a, b) => order(a) - order(b)).map((key, i) => {
      const owner = owned && (key === 'userA' || key === 'userB') ? key : undefined
      return { key, owner, who: owner === 'userA' ? '회원 A' : owner === 'userB' ? '회원 B' : `행 ${i + 1}` }
    }),
  }
}
