import type { Finding } from '../core/rls/types'
import { counts, findingsOf, type ResultState } from '../flow/state'
import { DISCLAIMER, SEVERITY_LABEL } from './labels'
import styles from './ResultScreen.module.css'
import { StatusBadge } from './StatusBadge'

export function ResultScreen({ state, onRestart }: { state: ResultState; onRestart: () => void }) {
  const { failures } = state.scan
  const { notes = [] } = state.project
  const findings = findingsOf(state)
  const total = counts(findings)
  const passed = findings.filter((f) => f.status === 'passed')
  return (
    <div className={styles.screen}>
      <div className={styles.head}>
        <h1 tabIndex={-1}>{state.project.name} 점검 결과</h1>
        <button onClick={onRestart}>처음으로</button>
      </div>
      <dl className={styles.counts} data-testid="counts">
        <div><dt><StatusBadge status="reproduced" /></dt><dd>{total.reproduced}</dd></div>
        {total.confirmed > 0 && <div><dt><StatusBadge status="confirmed" /></dt><dd>{total.confirmed}</dd></div>}
        <div><dt><StatusBadge status="needs_review" /></dt><dd>{total.needsReview}</dd></div>
        <div><dt><StatusBadge status="passed" /></dt><dd>{total.passed}</dd></div>
        <div><dt><StatusBadge status="inconclusive" /></dt><dd>{total.inconclusive}</dd></div>
      </dl>
      {state.error && <p role="alert" className={styles.error}>{state.error}</p>}
      <FindingList findings={findings.filter((f) => f.status !== 'passed')} />
      {passed.length > 0 && (
        <details className={styles.fold}>
          <summary>통과한 점검 {passed.length}개 보기</summary>
          <FindingList findings={passed} />
        </details>
      )}
      {failures.length > 0 && (
        <details className={styles.fold}>
          <summary>실행하지 못한 SQL {failures.length}개 보기</summary>
          <ul className={styles.failures}>
            {failures.map((f, i) => <li key={i}>{f.file} {f.line}번째 줄: {f.message}</li>)}
          </ul>
        </details>
      )}
      {notes.length > 0 && (
        <section aria-labelledby="notes-title">
          <h2 id="notes-title">점검하지 않은 것</h2>
          <ul className={styles.failures}>{notes.map((note) => <li key={note}>{note}</li>)}</ul>
        </section>
      )}
      <p className={styles.quiet}>{DISCLAIMER}</p>
    </div>
  )
}

function FindingList({ findings }: { findings: Finding[] }) {
  if (findings.length === 0) return <p>이 점검에서 문제로 나온 항목이 없습니다.</p>
  return (
    <ul className={styles.list}>
      {findings.map((finding) => (
        <li key={finding.id}>
          <StatusBadge status={finding.status} />
          <a className={styles.title} href={`#${encodeURIComponent(finding.id)}`}>{finding.title}</a>
          <p className={styles.meta}>
            {finding.severity && <span>{SEVERITY_LABEL[finding.severity]}</span>}
            {finding.location && <span>{finding.location.file.split('/').pop()} {finding.location.line}번째 줄</span>}
          </p>
        </li>
      ))}
    </ul>
  )
}
