import type { Status } from '../core/rls/types'
import { STATUS_LABEL } from './labels'
import styles from './StatusBadge.module.css'

const MARK: Record<Status, string> = {
  reproduced: 'M5 5l8 8M13 5l-8 8',
  confirmed: 'M5 5l8 8M13 5l-8 8',
  needs_review: 'M9 4v6M9 13v.5',
  passed: 'M4.5 9.5l3 3 6-7',
  inconclusive: 'M5 9h8',
}

/** 색을 구분하지 못해도 알 수 있게 모양과 글자를 함께 쓴다. */
export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`${styles.badge} ${styles[status]}`}>
      <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {status === 'needs_review' ? <path d="M9 1 17 16H1Z" fill="currentColor" stroke="currentColor" />
          : status === 'passed' ? <circle cx="9" cy="9" r="9" fill="currentColor" stroke="none" />
          : <rect width="18" height="18" rx={status === 'inconclusive' ? 9 : 3} fill="currentColor" stroke="none" />}
        <path d={MARK[status]} />
      </svg>
      {STATUS_LABEL[status]}
    </span>
  )
}
