import type { SqlFile } from '../core/rls/migrate'
import type { ScanResult, VerifyResult } from '../core/rls/scan'
import { EngineError, type EngineRequest, type EngineResponse, type Step } from './protocol'

type WithoutId<T> = T extends { id: number } ? Omit<T, 'id'> : never

/** DB Worker와 통신한다. 취소하거나 시간이 지나면 Worker를 버리고 다음 요청에서 새로 만든다. */
export class EngineClient {
  private worker: Worker | null = null
  private nextId = 1
  private queue: Promise<unknown> = Promise.resolve()
  private abort: ((error: EngineError) => void) | null = null
  private generation = 0

  constructor(private readonly createWorker: () => Worker, private readonly timeoutMs = 60_000) {}

  async warm(): Promise<void> {
    await this.request({ type: 'warm' })
  }

  scan(files: SqlFile[], publicTables: string[], onProgress: (step: Step) => void): Promise<ScanResult> {
    return this.request({ type: 'scan', files, publicTables }, onProgress) as Promise<ScanResult>
  }

  verify(files: SqlFile[], table: string, fixSql: string, before: ScanResult): Promise<VerifyResult> {
    return this.request({ type: 'verify', files, table, fixSql, before }) as Promise<VerifyResult>
  }

  /** 진행 중인 요청과 기다리는 요청을 모두 취소한다. */
  cancel(): void {
    this.generation++
    this.abort?.(new EngineError('cancelled'))
    this.discard()
  }

  dispose(): void {
    this.cancel()
  }

  private request(body: WithoutId<EngineRequest>, onProgress?: (step: Step) => void) {
    const generation = this.generation
    const run = this.queue.then(() => {
      if (generation !== this.generation) throw new EngineError('cancelled')
      return this.send(body, onProgress)
    })
    this.queue = run.catch(() => {})
    return run
  }

  private send(body: WithoutId<EngineRequest>, onProgress?: (step: Step) => void) {
    return new Promise<ScanResult | VerifyResult | null>((resolve, reject) => {
      const id = this.nextId++
      const finish = () => {
        clearTimeout(timer)
        this.abort = null
      }
      const fail = (error: EngineError, discard: boolean) => {
        finish()
        if (discard) this.discard()
        reject(error)
      }
      const timer = setTimeout(() => fail(new EngineError('timeout'), true), this.timeoutMs)
      this.abort = (error) => fail(error, true)
      try {
        this.worker ??= this.createWorker()
        this.worker.onerror = (event) => fail(new EngineError('load', event.message), true)
        this.worker.onmessage = ({ data }: MessageEvent<EngineResponse>) => {
          if (data.id !== id) return
          if (data.type === 'progress') onProgress?.(data.step)
          else if (data.type === 'failed') fail(new EngineError(data.load ? 'load' : 'failed', data.message), data.load === true)
          else {
            finish()
            resolve(data.result)
          }
        }
        this.worker.postMessage({ ...body, id })
      } catch (error) {
        fail(new EngineError('load', String(error)), true)
      }
    })
  }

  private discard() {
    if (!this.worker) return
    this.worker.onmessage = null
    this.worker.onerror = null
    this.worker.terminate()
    this.worker = null
  }
}
