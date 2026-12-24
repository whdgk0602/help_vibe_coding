import { useEffect, useRef, useState } from 'react'
import type { Actor } from '../core/rls/types'
import { marketExample } from '../examples/market'
import { Icon } from './Icon'
import { Message } from './Message'
import { PerspectiveField, type PersonRow } from './PerspectiveTable'
import styles from './StartScreen.module.css'

const PEOPLE: PersonRow[] = [
  { key: 'minji', owner: 'userA', who: '민지' },
  { key: 'junho', owner: 'userB', who: '준호' },
]
const EVERYONE = new Map([['minji', { 연락처: '010-0000-1234' }], ['junho', { 연락처: '010-0000-5678' }]])

interface Props {
  error?: string
  /** 예제 체험이 실패해서 다시 시도할 수 있음 */
  canRetry: boolean
  onStart: () => void
  onUpload: (file: File) => void
}

export function StartScreen({ error, canRetry, onStart, onUpload }: Props) {
  const [viewer, setViewer] = useState<Actor>('anon')
  const [dragging, setDragging] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const onFile = useRef(onUpload)
  useEffect(() => { onFile.current = onUpload })

  // 화면 어디에 놓아도 받는다. 막지 않으면 브라우저가 파일을 열면서 페이지를 떠난다.
  useEffect(() => {
    const over = (event: DragEvent) => {
      event.preventDefault()
      setDragging(true)
    }
    const leave = (event: DragEvent) => { if (!event.relatedTarget) setDragging(false) }
    const drop = (event: DragEvent) => {
      event.preventDefault()
      setDragging(false)
      const file = event.dataTransfer?.files[0]
      if (file) onFile.current(file)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [])

  return (
    <div className={styles.layout}>
      <div className={styles.intro}>
        <div className={styles.words}>
          <h1 tabIndex={-1}>내 앱, 다른 회원이 <br />들여다볼 수 있을까?</h1>
          <p className={styles.lead}>Supabase 앱의 접근 규칙을 브라우저 안의 연습용 DB에 옮겨 놓고, 다른 사람인 척 직접 들어가 봅니다. 뚫리면 고치고, 막혔는지 다시 확인합니다.</p>
          {error && <Message tone="breach" icon="warning" role="alert">{error}</Message>}
        </div>
        <div className={styles.start}>
          <div className={styles.actions}>
            <button data-primary onClick={onStart}>{error && canRetry ? '다시 시도' : '취약한 예제로 체험하기'}</button>
            <button data-wide onClick={() => input.current!.click()}>내 프로젝트 ZIP 올리기</button>
            <input ref={input} type="file" accept=".zip" hidden onChange={(event) => {
              const file = event.target.files?.[0]
              // 비워 두어야 같은 파일을 다시 골라도 알아챈다.
              event.target.value = ''
              if (file) onUpload(file)
            }} />
          </div>
          <div className={styles.quiet}>
            <p>코드는 이 브라우저 안에서만 분석됩니다.</p>
            <p>최대 20MB. node_modules와 .next는 빼고 압축하세요.</p>
          </div>
        </div>
      </div>
      <PerspectiveField title="회원 연락처를 누가 볼 수 있을까요?" app={marketExample.name} caption="접근 규칙이 없는 앱의 회원 목록"
        columns={['연락처']} rows={PEOPLE} viewer={viewer} onViewer={setViewer} visible={EVERYONE}>
        <p>지어낸 예시입니다. 규칙이 없으면 누구의 눈으로 봐도 모두 보입니다.</p>
      </PerspectiveField>
      {dragging && (
        <div className={styles.overlay}>
          <div className={styles.drop}>
            <span className={styles.file}><Icon name="zip" size={48} /></span>
            <p role="status">여기에 놓으면 점검을 시작합니다.</p>
            <p className={styles.promise}>코드는 이 브라우저 안에서만 분석됩니다.</p>
          </div>
        </div>
      )}
    </div>
  )
}
