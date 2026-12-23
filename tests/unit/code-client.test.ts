import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { analyzeZip } from '../../src/flow/code-client'
import type { CodeResponse } from '../../src/flow/protocol'

class FakeWorker {
  terminated = 0
  onmessage: ((event: { data: CodeResponse }) => void) | null = null
  onerror: ((event: { message: string }) => void) | null = null
  postMessage() {}
  terminate() { this.terminated++ }
  reply(data: CodeResponse) { this.onmessage?.({ data }) }
}
let worker: FakeWorker
beforeEach(() => { vi.useFakeTimers(); worker = new FakeWorker() })
afterEach(() => vi.useRealTimers())
const start = () => analyzeZip({ size: 1 } as File, () => worker as unknown as Worker, () => {})
const project = { name: 'p', migrations: [{ path: '1.sql', content: '' }], notes: ['n'] }

test('코드 분석이 끝나지 않거나 실패해도 DB 점검은 이어 간다', async () => {
  for (const end of [() => vi.advanceTimersByTime(60_000), () => worker.reply({ type: 'failed', message: 'x' }), () => worker.onerror?.({ message: 'x' })]) {
    worker = new FakeWorker()
    const { result } = start()
    worker.reply({ type: 'project', project })
    end()
    expect(await result).toMatchObject({ ...project, findings: [{ id: 'code/failed', status: 'inconclusive' }] })
    expect(worker.terminated).toBe(1)
  }
})

test('프로젝트를 알아보기 전에 실패하면 오류', async () => {
  const { result } = start()
  const check = expect(result).rejects.toMatchObject({ kind: 'timeout' })
  vi.advanceTimersByTime(60_000)
  await check
})

test('취소하면 결과를 돌려주지 않는다', async () => {
  const { result, cancel } = start()
  worker.reply({ type: 'project', project })
  const check = expect(result).rejects.toMatchObject({ kind: 'cancelled' })
  cancel()
  await check
})
