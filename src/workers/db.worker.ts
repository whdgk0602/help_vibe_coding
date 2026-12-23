import { createDb } from '../core/rls/migrate'
import { type OnProgress, scan, verifyFix } from '../core/rls/scan'
import type { EngineRequest, EngineResponse } from '../flow/protocol'

const send = (response: EngineResponse) => postMessage(response)
let loaded = false

/** 첫 DB가 뜨지 않으면 분석 도구를 내려받지 못했거나 브라우저가 지원하지 않는 것이다. */
async function load() {
  if (loaded) return
  // PGlite는 WASM을 받지 못하면 실패를 알리지 않고 멈추므로, 처리되지 않은 오류를 직접 잡는다.
  let onFailure!: (event: PromiseRejectionEvent) => void
  const failure = new Promise<never>((_, reject) => {
    onFailure = (event) => {
      event.preventDefault()
      reject(event.reason)
    }
    addEventListener('unhandledrejection', onFailure)
  })
  try {
    await (await Promise.race([createDb('legacy'), failure])).close()
    loaded = true
  } finally {
    removeEventListener('unhandledrejection', onFailure)
  }
}

/** 같은 단계의 소식은 0.2초에 한 번만 보낸다. */
function reporter(id: number): OnProgress {
  let last = { step: '', at: 0 }
  return (step, done, total) => {
    if (step === last.step && performance.now() - last.at < 200) return
    last = { step, at: performance.now() }
    send({ id, type: 'progress', step, done, total })
  }
}

async function handle(request: EngineRequest) {
  const { id } = request
  try {
    if (request.type === 'scan') send({ id, type: 'progress', step: 'db' })
    await load()
  } catch (error) {
    send({ id, type: 'failed', message: String(error), load: true })
    return
  }
  try {
    if (request.type === 'warm') send({ id, type: 'done', result: null })
    else if (request.type === 'scan')
      send({ id, type: 'done', result: await scan(request.files, {
        publicTables: new Set(request.publicTables),
        onProgress: reporter(id),
      }) })
    else send({ id, type: 'done', result: await verifyFix(request.files, request.table, request.fixSql, request.before, reporter(id)) })
  } catch (error) {
    send({ id, type: 'failed', message: error instanceof Error ? error.message : String(error) })
  }
}

onmessage = (event: MessageEvent<EngineRequest>) => void handle(event.data)
