import { fileName, toMarkdown } from '../core/report/markdown'
import type { Finding } from '../core/rls/types'
import { groupFindings } from '../flow/groups'
import { counts, findingsOf, fixesOf, type ResultState } from '../flow/state'
import { Icon } from './Icon'
import { DISCLAIMER, SEVERITY_LABEL } from './labels'
import { Message } from './Message'
import styles from './ResultScreen.module.css'
import { StatusBadge } from './StatusBadge'

interface Props {
  state: ResultState
  drafts: Record<string, string>
  /** 펼친 묶음. 상세를 보고 돌아와도 그대로 둔다. */
  opened: Set<string>
  onRestart: () => void
}

export function ResultScreen({ state, drafts, opened, onRestart }: Props) {
  const { failures } = state.scan
  const { notes = [] } = state.project
  const findings = findingsOf(state)
  const total = counts(findings)
  const passed = findings.filter((f) => f.status === 'passed')
  const save = () => {
    const date = new Date().toLocaleDateString('sv-SE')
    const text = toMarkdown({ project: state.project.name, date, findings, failures, notes, fixes: fixesOf(state, drafts) })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }))
    link.download = fileName(state.project.name, date)
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  }
  return (
    <div className={styles.screen}>
      <div className={styles.head}>
        <div className={styles.title}>
          <h1 tabIndex={-1}>{state.project.name} 점검 결과</h1>
          <div className={styles.actions}>
            <button data-small data-white aria-disabled={state.rescanning} onClick={() => { if (!state.rescanning) save() }}>Markdown으로 저장</button>
            <button data-small data-white onClick={onRestart}>처음으로</button>
          </div>
        </div>
        <dl className={styles.counts} data-testid="counts">
          <div><dt><StatusBadge status="reproduced" /></dt><dd>{total.reproduced}</dd></div>
          {total.confirmed > 0 && <div><dt><StatusBadge status="confirmed" /></dt><dd>{total.confirmed}</dd></div>}
          <div><dt><StatusBadge status="needs_review" /></dt><dd>{total.needsReview}</dd></div>
          <div><dt><StatusBadge status="passed" /></dt><dd>{total.passed}</dd></div>
          <div><dt><StatusBadge status="inconclusive" /></dt><dd>{total.inconclusive}</dd></div>
        </dl>
      </div>
      {state.error && <Message tone="breach" icon="warning" role="alert">{state.error}</Message>}
      <FindingList findings={findings.filter((f) => f.status !== 'passed')} opened={opened} />
      {passed.length + failures.length > 0 && (
        <div className={styles.folds}>
          {passed.length > 0 && (
            <details>
              <summary>통과한 점검 {passed.length}개 보기<Icon name="down" /></summary>
              <FindingList findings={passed} />
            </details>
          )}
          {failures.length > 0 && (
            <details>
              <summary>실행하지 못한 SQL {failures.length}개 보기<Icon name="down" /></summary>
              <ul className={styles.plain}>
                {failures.map((f, i) => <li key={i}>{f.file} {f.line}번째 줄: {f.message}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}
      {notes.length > 0 && (
        <section className={styles.notes} aria-labelledby="notes-title">
          <h2 id="notes-title">점검하지 않은 것</h2>
          <ul className={styles.plain}>{notes.map((note) => <li key={note}>{note}</li>)}</ul>
        </section>
      )}
      <p>{DISCLAIMER}</p>
    </div>
  )
}

function FindingList({ findings, opened }: { findings: Finding[]; opened?: Set<string> }) {
  if (findings.length === 0) return <p className={styles.empty}>이 점검에서 문제로 나온 항목이 없습니다.</p>
  return (
    <ul className={`${styles.list} ${opened ? '' : styles.quietList}`}>
      {(opened ? groupFindings(findings) : findings.map((f) => ({ key: f.id, title: undefined, findings: [f] }))).map((group) => (
        <li key={group.key}>
          <StatusBadge status={group.findings[0]!.status} />
          {group.title === undefined ? <FindingLink finding={group.findings[0]!} /> : (
            <details open={opened!.has(group.key)}
              onToggle={(event) => { if (event.currentTarget.open) opened!.add(group.key); else opened!.delete(group.key) }}>
              <summary>
                {group.title} {group.findings.length}개<Icon name="down" />
                {group.findings[0]!.severity && <span className={styles.severity}>{SEVERITY_LABEL[group.findings[0]!.severity]}</span>}
              </summary>
              <ul>{group.findings.map((finding) => <li key={finding.id}><FindingLink finding={finding} /></li>)}</ul>
            </details>
          )}
        </li>
      ))}
    </ul>
  )
}

function FindingLink({ finding }: { finding: Finding }) {
  return (
    <>
      <div className={styles.item}>
        <a href={`#${encodeURIComponent(finding.id)}`}>{finding.title}</a>
        <p className={styles.meta}>
          {finding.severity && <span>{SEVERITY_LABEL[finding.severity]}</span>}
          {finding.location && <span>{finding.location.file} {finding.location.line}번째 줄</span>}
        </p>
      </div>
      <Icon name="right" size={20} />
    </>
  )
}
