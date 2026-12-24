import { type ReactNode, type Ref, useId } from 'react'
import type { Actor } from '../core/rls/types'
import { Icon, type IconName } from './Icon'
import { ACTOR_LABEL } from './labels'
import styles from './PerspectiveTable.module.css'

const ORDER: Actor[] = ['anon', 'userB', 'userA']

function Avatar({ actor, letter }: { actor: Actor; letter: string }) {
  return (
    <span className={`${styles.avatar} ${styles[actor]}`} aria-hidden="true">
      {actor !== 'anon' ? letter : (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <circle cx="12" cy="8.2" r="4" />
          <path d="M4.5 20.5C5 16.4 8 14.8 12 14.8S19 16.4 19.5 20.5" />
        </svg>
      )}
    </span>
  )
}

/** 이름의 마지막 낱말에서 한 글자. '회원 A'는 A, '민지'는 민 */
const initial = (who: string) => who.split(' ').at(-1)![0]!

export function PerspectiveSwitch({ value, onChange, rows }: { value: Actor; onChange: (actor: Actor) => void; rows: PersonRow[] }) {
  const name = useId()
  const letter = (actor: Actor) => initial(rows.find((row) => row.owner === actor)?.who ?? (actor === 'userA' ? 'A' : 'B'))
  return (
    <fieldset className={styles.people} aria-label="누구의 눈으로 볼까요?">
      {ORDER.map((actor) => (
        <label key={actor}>
          <input type="radio" name={name} checked={value === actor} onChange={() => onChange(actor)} />
          <span><Avatar actor={actor} letter={letter(actor)} />{ACTOR_LABEL[actor]}</span>
        </label>
      ))}
    </fieldset>
  )
}

export type Side = 'before' | 'after'
export const SIDE_LABEL: Record<Side, string> = { before: '수정 전', after: '수정 후' }

export function SideSwitch({ value, onChange }: { value: Side; onChange: (side: Side) => void }) {
  const name = useId()
  return (
    <fieldset className={styles.sides} aria-label="수정 전과 수정 후">
      {(['before', 'after'] as const).map((side) => (
        <label key={side}>
          <input type="radio" name={name} checked={value === side} onChange={() => onChange(side)} />
          <span>{SIDE_LABEL[side]}</span>
        </label>
      ))}
    </fieldset>
  )
}

export interface PersonRow {
  key: string
  /** 이 행의 주인. 회원이 아니면 undefined */
  owner?: Actor
  who: string
}

interface TableProps {
  /** 휴대폰 모양 화면 위에 쓰는 앱 이름 */
  app: string
  caption: string
  columns: string[]
  rows: PersonRow[]
  viewer: Actor
  /** 이 시점에서 실제로 읽힌 행의 key와 값. 읽히지 않은 컬럼은 없다. */
  visible: Map<string, Record<string, string | null>>
  /** 값이 길어 옆으로 놓을 수 없음. 시점을 바꿔도 모양이 그대로이게 모든 값을 보고 정한다. */
  long?: boolean
  /** 누구나 봐도 되는 데이터인지 아직 모르거나 공개로 지정함 */
  mayBePublic?: boolean
}

/** 임베딩처럼 긴 값은 앞부분만 보여준다. */
const shorten = (value: string | null | undefined) => (value == null ? '없음' : value.length > 80 ? `${value.slice(0, 80)}…` : value)

type See = 'hidden' | 'own' | 'open' | 'leak'
const NOTE: Record<See, string> = { hidden: '가려짐', own: '내 정보', open: '보임', leak: '남의 정보가 보임' }
const ICON: Record<See, IconName> = { hidden: 'hidden', own: 'own', open: 'open', leak: 'leak' }

/** 막대로 가린 값. 읽히지 않은 값은 화면에 넣지 않고 빈칸만 덮는다. */
function Value({ row, column }: { row?: Record<string, string | null>; column: string }) {
  const seen = row !== undefined && column in row
  return (
    <span className={`${styles.value} ${seen ? '' : styles.covered}`}>
      {seen ? shorten(row[column]) : <span aria-hidden="true">&nbsp;</span>}
      <span className={styles.bar} aria-hidden="true" />
    </span>
  )
}

/** 같은 앱 화면을 다른 사람의 눈으로 보여준다. 읽히지 않은 행은 가린다. */
export function PerspectiveTable({ app, caption, columns, rows, viewer, visible, long, mayBePublic }: TableProps) {
  const stacked = columns.length > 2 || long === true
  const roomy = columns.length === 1 && !stacked
  return (
    <div className={styles.phone}>
      <div className={styles.app}><b>{app}</b><span>{ACTOR_LABEL[viewer]}</span></div>
      <table className={`${styles.table} ${stacked ? styles.stacked : ''} ${roomy ? '' : styles.tight}`}>
        <caption className={styles.unseen}>{caption}</caption>
        <thead>
          <tr><th scope="col">주인</th>{stacked ? <th scope="col">데이터</th> : columns.map((column) => <th scope="col" key={column}>{column}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const values = visible.get(row.key)
            const see: See = !values ? 'hidden' : row.owner === viewer ? 'own' : mayBePublic ? 'open' : 'leak'
            const note = <span className={styles.note}><Icon name={ICON[see]} />{NOTE[see]}</span>
            return (
              <tr key={row.key} className={styles[see]}>
                <th scope="row"><span className={styles.owner}>{row.owner && <Avatar actor={row.owner} letter={initial(row.who)} />}{row.who}</span></th>
                {stacked ? (
                  <td>
                    {note}
                    <div className={styles.pairs}>
                      {columns.map((column) => <div key={column}><span>{column}</span><Value row={values} column={column} /></div>)}
                    </div>
                  </td>
                ) : columns.map((column, i) => <td key={column}><Value row={values} column={column} />{i === columns.length - 1 && note}</td>)}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

interface FieldProps extends TableProps {
  title: string
  onViewer: (actor: Actor) => void
  /** 제목 대신 읽어 줄 구역 이름 */
  label?: string
  /** 시점 버튼 아래 */
  controls?: ReactNode
  /** 앱 화면 옆 아래쪽 */
  children?: ReactNode
  ref?: Ref<HTMLElement>
}

/** 시점 버튼과 앱 화면을 나란히 놓은 민트 구역 */
export function PerspectiveField({ title, onViewer, label, controls, children, ref, ...table }: FieldProps) {
  const id = useId()
  return (
    <section ref={ref} className={styles.field} aria-label={label} aria-labelledby={label ? undefined : id}>
      <div className={styles.top}>
        <h2 id={id}>{title}</h2>
        <PerspectiveSwitch value={table.viewer} onChange={onViewer} rows={table.rows} />
        {controls}
      </div>
      <div className={styles.screen}><PerspectiveTable {...table} /></div>
      <div className={styles.bottom}>{children}</div>
    </section>
  )
}
