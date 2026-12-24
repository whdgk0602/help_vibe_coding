import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'
import styles from './Message.module.css'

export function Message({ tone, icon, role, children }: { tone: 'breach' | 'held'; icon: IconName; role?: 'alert'; children: ReactNode }) {
  return <div role={role} className={`${styles.message} ${styles[tone]}`}><Icon name={icon} size={22} /><div>{children}</div></div>
}
