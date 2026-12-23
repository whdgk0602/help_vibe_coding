import type { Step } from '../flow/protocol'
import type { Project } from '../flow/state'
import { CODE_STEPS, STEPS } from './labels'
import styles from './ProgressScreen.module.css'

interface Props {
  project?: Project
  step: Step
  done?: number
  total?: number
  onCancel: () => void
}

export function ProgressScreen({ project, step, done, total, onCancel }: Props) {
  const steps = !project || project.uploaded ? [...CODE_STEPS, ...STEPS] : STEPS
  const current = steps.findIndex(([key]) => key === step)
  return (
    <div className={styles.screen}>
      <h1 tabIndex={-1}>{project ? `${project.name} 앱에 들어가 보는 중입니다` : '올린 프로젝트를 읽는 중입니다'}</h1>
      <ol className={styles.steps}>
        {steps.map(([key, label], i) => (
          <li key={key} aria-current={i === current ? 'step' : undefined}>
            <span>{label}</span>
            <span className={i < current ? styles.done : undefined}>{i < current ? '완료' : i === current ? (total ? `${done!.toLocaleString('ko-KR')} / ${total.toLocaleString('ko-KR')}` : '진행 중') : '대기'}</span>
          </li>
        ))}
      </ol>
      <p className={styles.live} aria-live="polite">{`${current + 1}단계, ${steps[current]![1]}`}</p>
      <button onClick={onCancel}>취소</button>
    </div>
  )
}
