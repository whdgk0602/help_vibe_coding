import styles from './Icon.module.css'

/** 20px 격자에 선으로 그린 아이콘. 색은 글자색을 따른다. */
const PATHS = {
  leak: 'M2 2H18V18H2ZM6 6L14 14M14 6L6 14',
  hidden: 'M2 6H18V14H2ZM2 10H18',
  own: 'M10 2A8 8 0 1 0 10 18A8 8 0 1 0 10 2M6 10L9 13L14 7',
  open: 'M10 2A8 8 0 1 0 10 18A8 8 0 1 0 10 2',
  warning: 'M10 2.2L18.6 17.6H1.4ZM10 7.6V12M10 13.6V15.4',
  zip: 'M4 1.5H12L16 5.5V18.5H4ZM12 1.5V5.5H16M8.5 5V7M10.5 7V9M8.5 9V11M10.5 11V13',
  down: 'M4 7L10 13L16 7',
  right: 'M7.5 4L13.5 10L7.5 16',
  done: 'M3 10.5L8 15.5L17 5',
  waiting: 'M10 6A4 4 0 1 0 10 14A4 4 0 1 0 10 6',
} as const
const WIDTH: Partial<Record<keyof typeof PATHS, number>> = { warning: 2, zip: 2, down: 2, waiting: 2, done: 2.4 }

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth={WIDTH[name] ?? 2.2}
        strokeLinejoin={name === 'warning' || name === 'right' ? 'round' : undefined} strokeLinecap={name === 'right' ? 'round' : undefined} />
    </svg>
  )
}

export function Spinner({ size = 20 }: { size?: number }) {
  return (
    <svg className={styles.spinner} width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4">
      <circle cx="10" cy="10" r="7.5" opacity=".28" />
      <path d="M10 2.5A7.5 7.5 0 0 1 17.5 10" />
    </svg>
  )
}

export function Logo() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="11" fill="var(--action)" />
      <path d="M10.5 7.5C6.2 12.4 6.2 19.6 10.5 24.5M21.5 7.5C25.8 12.4 25.8 19.6 21.5 24.5" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
      <rect x="11.4" y="13" width="9.2" height="6" rx="2" fill="#fff" />
    </svg>
  )
}
