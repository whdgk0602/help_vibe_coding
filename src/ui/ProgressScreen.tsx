import type { Step } from '../flow/protocol'
import type { Project } from '../flow/state'
import { STEPS } from './labels'
import styles from './ProgressScreen.module.css'

export function ProgressScreen({ project, step, onCancel }: { project: Project; step: Step; onCancel: () => void }) {
  const current = STEPS.findIndex(([key]) => key === step)
  return (
    <div className={styles.screen}>
      <h1 tabIndex={-1}>{project.name} 앱에 들어가 보는 중입니다</h1>
      <ol className={styles.steps}>
        {STEPS.map(([key, label], i) => (
          <li key={key} aria-current={i === current ? 'step' : undefined}>
            <span>{label}</span>
            <span className={i < current ? styles.done : undefined}>{i < current ? '완료' : i === current ? '진행 중' : '대기'}</span>
          </li>
        ))}
      </ol>
      <p className={styles.live} aria-live="polite">{`${current + 1}단계, ${STEPS[current]![1]}`}</p>
      <button onClick={onCancel}>취소</button>
    </div>
  )
}
