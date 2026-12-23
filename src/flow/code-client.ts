import type { Analysis } from '../core/analyze'
import { LIMITS } from '../core/archive/limits'
import { AnalyzeError } from '../core/errors'
import { type CodeResponse, EngineError } from './protocol'

const TIMEOUT_MS = 60_000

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
    const timer = setTimeout(() => finish(() => reject(new EngineError('timeout'))), TIMEOUT_MS)
    cancel = () => finish(() => reject(new EngineError('cancelled')))
    worker.onerror = (event) => finish(() => reject(new EngineError('load', event.message)))
    worker.onmessage = ({ data }: MessageEvent<CodeResponse>) => {
      if (data.type === 'progress') onProgress(data.step)
      else if (data.type === 'done') finish(() => resolve(data.analysis))
      else finish(() => reject(data.type === 'rejected' ? new AnalyzeError(data.kind) : new EngineError('failed', data.message)))
    }
    worker.postMessage(file)
  })
  return { result, cancel: () => cancel() }
}
