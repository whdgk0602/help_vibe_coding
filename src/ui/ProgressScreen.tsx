import type { Step } from '../flow/protocol'
import type { Project } from '../flow/state'
import { Icon, Spinner } from './Icon'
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
      <div className={styles.title}>
        <h1 tabIndex={-1}>{project ? `${project.name} 앱에 들어가 보는 중입니다` : '올린 프로젝트를 읽는 중입니다'}</h1>
        <button data-small data-white onClick={onCancel}>취소</button>
      </div>
      <ol className={styles.steps}>
        {steps.map(([key, label], i) => (
          <li key={key} aria-current={i === current ? 'step' : undefined} className={i < current ? styles.done : undefined}>
            {i < current ? <Icon name="done" size={22} /> : i === current ? <Spinner size={22} /> : <Icon name="waiting" size={22} />}
            <span>{label}</span>
            <b>{i < current ? '완료' : i === current ? (total ? `${done!.toLocaleString('ko-KR')} / ${total.toLocaleString('ko-KR')}` : '진행 중') : '대기'}</b>
            {i === current && total !== undefined && total > 0 && <span className={styles.track}><span style={{ transform: `scaleX(${done! / total})` }} /></span>}
          </li>
        ))}
      </ol>
      <p className={styles.live} aria-live="polite">{`${current + 1}단계, ${steps[current]![1]}`}</p>
    </div>
  )
}
