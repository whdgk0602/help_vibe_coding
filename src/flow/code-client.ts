import type { Analysis, ProjectSummary } from '../core/analyze'
import { LIMITS } from '../core/archive/limits'
import { AnalyzeError } from '../core/errors'
import type { Finding } from '../core/rls/types'
import { type CodeResponse, EngineError } from './protocol'

const TIMEOUT_MS = 60_000

const NOT_CHECKED: Finding = {
  id: 'code/failed', ruleId: 'code/failed', status: 'inconclusive', title: '코드를 점검하지 못했습니다', evidence: [],
  impact: '비밀 키와 서버 코드를 분석하다 멈췄습니다. 자동으로 만든 코드나 큰 파일을 빼고 다시 올려 보세요.',
}

/** ZIP을 분석한다. 끝나면 Worker를 종료하므로 올린 파일이 메모리에 남지 않는다. */
export function analyzeZip(file: File, createWorker: () => Worker, onProgress: (step: 'read' | 'code') => void): { result: Promise<Analysis>; cancel: () => void } {
  let cancel = () => {}
  const result = new Promise<Analysis>((resolve, reject) => {
    if (file.size > LIMITS.compressed) throw new AnalyzeError('too-large')
    let worker: Worker
    try {
      worker = createWorker()
    } catch (error) {
      throw new EngineError('load', String(error))
    }
    const finish = (settle: () => void) => {
      clearTimeout(timer)
      worker.onmessage = null
      worker.onerror = null
      worker.terminate()
      settle()
    }
    let project: ProjectSummary | undefined
    const fail = (error: Error) => finish(() => (project ? resolve({ ...project, findings: [NOT_CHECKED] }) : reject(error)))
    const timer = setTimeout(() => fail(new EngineError('timeout')), TIMEOUT_MS)
    cancel = () => finish(() => reject(new EngineError('cancelled')))
    worker.onerror = (event) => fail(new EngineError('load', event.message))
    worker.onmessage = ({ data }: MessageEvent<CodeResponse>) => {
      if (data.type === 'progress') onProgress(data.step)
      else if (data.type === 'project') project = data.project
      else if (data.type === 'done') finish(() => resolve(data.analysis))
      else fail(data.type === 'rejected' ? new AnalyzeError(data.kind) : new EngineError('failed', data.message))
    }
    worker.postMessage(file)
  })
  return { result, cancel: () => cancel() }
}
