'use client'

import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { marketExample } from '../examples/market'
import { analyzeZip } from '../flow/code-client'
import { EngineClient } from '../flow/engine-client'
import { EngineError } from '../flow/protocol'
import { errorMessage, findingsOf, type Project, reducer, type ResultState, unscanned } from '../flow/state'
import styles from './App.module.css'
import { DetailScreen } from './DetailScreen'
import { Logo } from './Icon'
import { ProgressScreen } from './ProgressScreen'
import { ResultScreen } from './ResultScreen'
import { StartScreen } from './StartScreen'

const createWorker = () => new Worker(new URL('../workers/db.worker.ts', import.meta.url), { type: 'module' })
const createCodeWorker = () => new Worker(new URL('../workers/code.worker.ts', import.meta.url), { type: 'module' })
const isCancelled = (error: unknown) => error instanceof EngineError && error.kind === 'cancelled'
const selectedFromUrl = () => decodeURIComponent(location.hash.slice(1))

const clearHash = () => {
  if (location.hash) history.replaceState(null, '', location.pathname)
}

export function App() {
  const [state, dispatch] = useReducer(reducer, { screen: 'start' })
  /** 테이블별로 사용자가 고친 수정 SQL */
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const openedGroups = useRef(new Set<string>())
  const engine = useRef<EngineClient | null>(null)
  // 화면이 뜨자마자 누르면 아래의 useEffect보다 먼저 쓰인다. 없으면 그때 만든다.
  const getEngine = useCallback(() => engine.current ??= new EngineClient(createWorker), [])
  const reading = useRef<{ cancel: () => void } | null>(null)
  const main = useRef<HTMLElement>(null)

  useEffect(() => {
    const client = getEngine()
    // 읽는 동안 DB를 준비해 둔다. 실패하면 버튼을 눌렀을 때 다시 시도하고 알린다.
    client.warm().catch(() => {})
    return () => {
      reading.current?.cancel()
      client.dispose()
      engine.current = null
    }
  }, [getEngine])

  // 다른 화면에 파일을 놓아도 브라우저가 그 파일을 열면서 결과를 버리지 않게 한다.
  useEffect(() => {
    const prevent = (event: DragEvent) => event.preventDefault()
    window.addEventListener('dragover', prevent)
    window.addEventListener('drop', prevent)
    return () => {
      window.removeEventListener('dragover', prevent)
      window.removeEventListener('drop', prevent)
    }
  }, [])

  // 상세 화면은 주소의 #뒤와 맞춘다. 결과는 메모리에만 있으므로 새로 열면 시작 화면이다.
  useEffect(() => {
    clearHash()
    const sync = () => {
      const id = selectedFromUrl()
      dispatch(id ? { type: 'opened', id } : { type: 'closed' })
    }
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  const finding = state.screen === 'result' ? findingsOf(state).find((f) => f.id === state.selected) : undefined
  const view = finding ? `detail:${finding.id}` : state.screen
  const previousView = useRef(view)
  useEffect(() => {
    if (previousView.current === view) return
    previousView.current = view
    window.scrollTo(0, 0)
    main.current?.querySelector('h1')?.focus({ preventScroll: true })
  }, [view])

  const run = useCallback(async (project: Project, publicTables: string[]) => {
    try {
      const scan = await getEngine().scan(project.files, publicTables, (step, done, total) => dispatch({ type: 'progressed', step, done, total }))
      dispatch({ type: 'scanned', scan })
    } catch (error) {
      if (!isCancelled(error)) dispatch({ type: 'failed', message: errorMessage(error) })
    }
  }, [getEngine])

  const start = () => {
    clearHash()
    openedGroups.current.clear()
    setDrafts({})
    dispatch({ type: 'started', project: marketExample })
    void run(marketExample, [])
  }

  const upload = async (file: File) => {
    clearHash()
    openedGroups.current.clear()
    setDrafts({})
    dispatch({ type: 'reading' })
    const task = analyzeZip(file, createCodeWorker, (step) => dispatch({ type: 'progressed', step }))
    reading.current = task
    try {
      const { name, migrations, findings, notes } = await task.result
      const project: Project = { name, files: migrations, uploaded: true, codeFindings: findings, notes }
      dispatch({ type: 'started', project })
      if (migrations.length > 0) void run(project, [])
      else dispatch({ type: 'scanned', scan: unscanned('rls/none') })
    } catch (error) {
      if (!isCancelled(error)) dispatch({ type: 'failed', message: errorMessage(error) })
    }
  }

  const togglePublic = (current: ResultState, table: string) => {
    const publicTables = current.publicTables.includes(table)
      ? current.publicTables.filter((t) => t !== table) : [...current.publicTables, table]
    // 공개 여부가 바뀌면 이전 수정안은 의도와 맞지 않는다.
    setDrafts(({ [table]: _old, ...others }) => others)
    dispatch({ type: 'publicToggled', table })
    void run(current.project, publicTables)
  }

  const verify = async (current: ResultState, table: string, fixSql: string) => {
    dispatch({ type: 'verified', table, verification: { status: 'running', sql: fixSql } })
    try {
      const result = await getEngine().verify(current.project.files, table, fixSql, current.scan)
      dispatch({ type: 'verified', table, verification: { status: 'done', sql: fixSql, result } })
    } catch (error) {
      if (!isCancelled(error)) dispatch({ type: 'verified', table, verification: { status: 'error', sql: fixSql, message: errorMessage(error) } })
    }
  }

  const restart = () => {
    getEngine().cancel()
    getEngine().warm().catch(() => {})
    dispatch({ type: 'restarted' })
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.brand}><Logo />뚫어봄</div>
        {finding && <button data-small onClick={() => history.back()}>결과로 돌아가기</button>}
      </header>
      <main ref={main}>
        {state.screen === 'start' && <StartScreen error={state.error} canRetry={!state.fromUpload} onStart={start} onUpload={(file) => void upload(file)} />}
        {state.screen === 'progress' && (
          <ProgressScreen {...state} onCancel={() => {
            reading.current?.cancel()
            getEngine().cancel()
            dispatch({ type: 'cancelled' })
          }} />
        )}
        {state.screen === 'result' && !finding && <ResultScreen state={state} drafts={drafts} opened={openedGroups.current} onRestart={restart} />}
        {state.screen === 'result' && finding && (
          <DetailScreen key={finding.id} finding={finding} state={state} drafts={drafts}
            onEdit={(table, sql) => {
              setDrafts((all) => ({ ...all, [table]: sql }))
              dispatch({ type: 'verified', table, verification: null })
            }}
            onVerify={(table, sql) => void verify(state, table, sql)}
            onTogglePublic={(table) => togglePublic(state, table)} />
        )}
      </main>
    </div>
  )
}
