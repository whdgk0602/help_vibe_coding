import type { ReactNode } from 'react'
import type { Status } from '../core/rls/types'
import { STATUS_LABEL } from './labels'
import styles from './StatusBadge.module.css'

const LINE = { fill: 'none', stroke: 'currentColor', strokeWidth: 2 }
const MARK = { fill: 'none', stroke: '#fff', strokeWidth: 2.2 }
const ICON: Record<Status, ReactNode> = {
  reproduced: <><rect x="1" y="1" width="18" height="18" rx="2" fill="currentColor" /><path d="M6 6L14 14M14 6L6 14" {...MARK} /></>,
  confirmed: <><path d="M10 0.5L19.5 10L10 19.5L0.5 10Z" fill="currentColor" /><path d="M10 5.2V11M10 12.8V15" {...MARK} /></>,
  needs_review: <><path d="M10 2.2L18.6 17.6H1.4Z" strokeLinejoin="round" {...LINE} /><path d="M10 7.6V12M10 13.6V15.4" {...LINE} /></>,
  passed: <><circle cx="10" cy="10" r="8.2" {...LINE} /><path d="M6 10.2L9 13L14 7.2" {...LINE} /></>,
  inconclusive: <><rect x="1.5" y="1.5" width="17" height="17" strokeDasharray="3.4 2.27" {...LINE} /><path d="M7.4 8A2.6 2.6 0 1 1 10 10.4V11.8M10 13.2V15" {...LINE} /></>,
}

/** 색을 구분하지 못해도 알 수 있게 모양과 글자를 함께 쓴다. */
export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`${styles.badge} ${styles[status]}`}>
      <svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true">{ICON[status]}</svg>
      {STATUS_LABEL[status]}
    </span>
  )
}
