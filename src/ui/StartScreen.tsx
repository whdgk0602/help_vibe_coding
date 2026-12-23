import { useState } from 'react'
import type { Actor } from '../core/rls/types'
import { type PersonRow, PerspectiveSwitch, PerspectiveTable } from './PerspectiveTable'
import styles from './StartScreen.module.css'

const PEOPLE: PersonRow[] = [
  { key: 'minji', owner: 'userA', who: '민지', cells: ['010-0000-1234'] },
  { key: 'junho', owner: 'userB', who: '준호', cells: ['010-0000-5678'] },
]
const EVERYONE = new Set(PEOPLE.map((person) => person.key))

export function StartScreen({ error, onStart }: { error?: string; onStart: () => void }) {
  const [viewer, setViewer] = useState<Actor>('anon')
  return (
    <div className={styles.layout}>
      <div className={styles.intro}>
        <h1 tabIndex={-1}>내 앱, 다른 회원이 들여다볼 수 있을까?</h1>
        <p className={styles.lead}>Supabase 앱의 접근 규칙을 브라우저 안의 연습용 DB에 옮겨 놓고, 다른 사람인 척 직접 들어가 봅니다. 뚫리면 고치고, 막혔는지 다시 확인합니다.</p>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button data-primary onClick={onStart}>{error ? '다시 시도' : '취약한 예제로 체험하기'}</button>
        <p className={styles.quiet}>코드는 이 브라우저 안에서만 분석됩니다.</p>
      </div>
      <section className={styles.demo} aria-labelledby="demo-title">
        <h2 id="demo-title">회원 연락처를 누가 볼 수 있을까요?</h2>
        <PerspectiveSwitch value={viewer} onChange={setViewer} />
        <PerspectiveTable caption="접근 규칙이 없는 앱의 회원 목록" columns={['연락처']} rows={PEOPLE} viewer={viewer} visible={EVERYONE} />
        <p className={styles.quiet}>지어낸 예시입니다. 규칙이 없으면 누구의 눈으로 봐도 모두 보입니다.</p>
      </section>
    </div>
  )
}
