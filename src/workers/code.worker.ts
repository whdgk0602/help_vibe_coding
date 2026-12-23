import { analyze, AnalyzeError } from '../core/analyze'
import type { CodeResponse } from '../flow/protocol'

const send = (response: CodeResponse) => postMessage(response)

onmessage = async ({ data: file }: MessageEvent<File>) => {
  let data: Uint8Array
  try {
    data = new Uint8Array(await file.arrayBuffer())
  } catch {
    // 폴더를 끌어다 놓았거나 그 사이에 파일이 사라졌다.
    send({ type: 'rejected', kind: 'not-zip' })
    return
  }
  try {
    send({ type: 'done', analysis: analyze(data, (step) => send({ type: 'progress', step }), (project) => send({ type: 'project', project })) })
  } catch (error) {
    send(error instanceof AnalyzeError ? { type: 'rejected', kind: error.kind } : { type: 'failed', message: '코드를 분석하다 오류가 났습니다.' })
  }
}
