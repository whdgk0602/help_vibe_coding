import { createDb } from '../core/rls/migrate'
import { scan, verifyFix } from '../core/rls/scan'
import type { EngineRequest, EngineResponse } from '../flow/protocol'

const send = (response: EngineResponse) => postMessage(response)
let loaded = false

/** 첫 DB가 뜨지 않으면 분석 도구를 내려받지 못했거나 브라우저가 지원하지 않는 것이다. */
async function load() {
  if (loaded) return
  await (await createDb('legacy')).close()
  loaded = true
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
        onProgress: (step) => send({ id, type: 'progress', step }),
      }) })
    else send({ id, type: 'done', result: await verifyFix(request.files, request.table, request.fixSql, request.before) })
  } catch (error) {
    send({ id, type: 'failed', message: error instanceof Error ? error.message : String(error) })
  }
}

onmessage = (event: MessageEvent<EngineRequest>) => void handle(event.data)
