import { useId } from 'react'
import type { Actor } from '../core/rls/types'
import { ACTOR_LABEL } from './labels'
import styles from './PerspectiveTable.module.css'

const ORDER: Actor[] = ['anon', 'userB', 'userA']

export function PerspectiveSwitch({ value, onChange }: { value: Actor; onChange: (actor: Actor) => void }) {
  const name = useId()
  return (
    <fieldset className={styles.switch} aria-label="누구의 눈으로 볼까요?">
      {ORDER.map((actor) => (
        <label key={actor}>
          <input type="radio" name={name} checked={value === actor} onChange={() => onChange(actor)} />
          <span>{ACTOR_LABEL[actor]}</span>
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

interface Props {
  caption: string
  columns: string[]
  rows: PersonRow[]
  viewer: Actor
  /** 이 시점에서 실제로 읽힌 행의 key와 값. 읽히지 않은 컬럼은 없다. */
  visible: Map<string, Record<string, string | null>>
  /** 누구나 봐도 되는 데이터인지 아직 모르거나 공개로 지정함 */
  mayBePublic?: boolean
  animate?: boolean
}

/** 임베딩처럼 긴 값은 앞부분만 보여준다. */
const shorten = (value: string | null | undefined) => (value == null ? '없음' : value.length > 80 ? `${value.slice(0, 80)}…` : value)

/** 같은 표를 다른 사람의 눈으로 보여준다. 읽히지 않은 행은 가린다. */
export function PerspectiveTable({ caption, columns, rows, viewer, visible, mayBePublic, animate }: Props) {
  return (
    <div className={styles.scroll}>
      <table className={`${styles.table} ${animate ? styles.animate : ''}`}>
        <caption>{caption}</caption>
        <thead>
          <tr><th scope="col">주인</th>{columns.map((column) => <th scope="col" key={column}>{column}</th>)}<th scope="col">보이는지</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const values = visible.get(row.key)
            const seen = values !== undefined
            const own = row.owner === viewer
            const note = !seen ? '가려짐' : own ? '내 정보' : mayBePublic ? '보임' : '남의 정보가 보임'
            return (
              <tr key={row.key} className={!seen ? styles.hidden : own ? styles.own : mayBePublic ? undefined : styles.exposed}>
                <th scope="row">{row.who}</th>
                {columns.map((column) => (
                  <td key={column}>{values && column in values ? shorten(values[column]) : <span className={styles.cell} aria-hidden="true">&nbsp;<span className={styles.cover} /></span>}</td>
                ))}
                <td>{note}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
