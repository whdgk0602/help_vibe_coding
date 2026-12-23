import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { ScanResult } from '../../src/core/rls/scan'
import { EngineClient } from '../../src/flow/engine-client'
import type { EngineRequest, EngineResponse } from '../../src/flow/protocol'

class FakeWorker {
  sent: EngineRequest[] = []
  terminated = 0
  onmessage: ((event: { data: EngineResponse }) => void) | null = null
  onerror: ((event: { message: string }) => void) | null = null
  postMessage(request: EngineRequest) { this.sent.push(request) }
  terminate() { this.terminated++ }
  reply(response: EngineResponse) { this.onmessage?.({ data: response }) }
}

const result: ScanResult = { findings: [], attacks: [], failures: [], grantMode: 'legacy' }
let workers: FakeWorker[]
let client: EngineClient
const flush = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  workers = []
  client = new EngineClient(() => {
    const worker = new FakeWorker()
    workers.push(worker)
    return worker as unknown as Worker
  }, { idleMs: 60_000, totalMs: 300_000 })
})
afterEach(() => vi.useRealTimers())

test('진행 상황을 알리고 결과를 돌려준다', async () => {
  const steps: string[] = []
  const pending = client.scan([], ['public.x'], (step) => steps.push(step))
  await flush()
  const { id } = workers[0]!.sent[0]!
  expect(workers[0]!.sent[0]).toMatchObject({ type: 'scan', publicTables: ['public.x'] })
  workers[0]!.reply({ id, type: 'progress', step: 'db' })
  workers[0]!.reply({ id: id + 99, type: 'progress', step: 'attack' })
  workers[0]!.reply({ id, type: 'done', result })
  expect(await pending).toBe(result)
  expect(steps).toEqual(['db'])
})

test('시간이 지나면 Worker를 종료하고 다음 요청은 새 Worker를 쓴다', async () => {
  const pending = expect(client.scan([], [], () => {})).rejects.toMatchObject({ kind: 'timeout' })
  await vi.advanceTimersByTimeAsync(60_000)
  await pending
  expect(workers[0]!.terminated).toBe(1)
  void client.scan([], [], () => {})
  await flush()
  expect(workers).toHaveLength(2)
})

test('진행 소식이 오는 동안은 기다리지만 전체 제한은 넘지 않는다', async () => {
  let error: unknown
  client.scan([], [], () => {}).catch((e: unknown) => { error = e })
  await flush()
  const { id } = workers[0]!.sent[0]!
  for (let i = 0; i < 5; i++) {
    await vi.advanceTimersByTimeAsync(50_000)
    workers[0]!.reply({ id, type: 'progress', step: 'migrate', done: i, total: 9 })
  }
  expect(error).toBeUndefined()
  await vi.advanceTimersByTimeAsync(49_999)
  expect(error).toBeUndefined()
  workers[0]!.reply({ id, type: 'progress', step: 'migrate', done: 6, total: 9 })
  await vi.advanceTimersByTimeAsync(1)
  expect(error).toMatchObject({ kind: 'timeout' })
})

test('진행 소식이 끊기면 중단한다', async () => {
  let error: unknown
  client.scan([], [], () => {}).catch((e: unknown) => { error = e })
  await flush()
  await vi.advanceTimersByTimeAsync(50_000)
  workers[0]!.reply({ id: workers[0]!.sent[0]!.id, type: 'progress', step: 'migrate' })
  await vi.advanceTimersByTimeAsync(59_999)
  expect(error).toBeUndefined()
  await vi.advanceTimersByTimeAsync(1)
  expect(error).toMatchObject({ kind: 'timeout' })
})

test('취소한 작업의 늦은 결과가 새 작업에 섞이지 않는다', async () => {
  const first = expect(client.scan([], [], () => {})).rejects.toMatchObject({ kind: 'cancelled' })
  await flush()
  const { id } = workers[0]!.sent[0]!
  client.cancel()
  await first
  let settled = false
  void client.scan([], [], () => {}).then(() => { settled = true })
  await flush()
  workers[0]!.reply({ id, type: 'done', result })
  await flush()
  expect(settled).toBe(false)
  expect(workers[0]!.terminated).toBe(1)
})

test('준비 작업이 끝난 뒤 점검하고, 제한 시간은 점검을 보낸 때부터 잰다', async () => {
  void client.warm()
  const pending = client.scan([], [], () => {})
  await flush()
  expect(workers[0]!.sent.map((r) => r.type)).toEqual(['warm'])
  await vi.advanceTimersByTimeAsync(50_000)
  workers[0]!.reply({ id: workers[0]!.sent[0]!.id, type: 'done', result: null })
  await flush()
  expect(workers[0]!.sent.map((r) => r.type)).toEqual(['warm', 'scan'])
  await vi.advanceTimersByTimeAsync(50_000)
  workers[0]!.reply({ id: workers[0]!.sent[1]!.id, type: 'done', result })
  expect(await pending).toBe(result)
})

test('준비가 실패해도 점검은 새 Worker로 시도한다', async () => {
  const warm = expect(client.warm()).rejects.toMatchObject({ kind: 'load' })
  void client.scan([], [], () => {})
  await flush()
  workers[0]!.onerror?.({ message: 'x' })
  await warm
  await flush()
  expect(workers[1]!.sent.map((r) => r.type)).toEqual(['scan'])
})

test('Worker를 만들지 못하면 load 오류', async () => {
  const broken = new EngineClient(() => { throw new Error('x') })
  await expect(broken.scan([], [], () => {})).rejects.toMatchObject({ kind: 'load' })
})

test('엔진이 실패를 알리면 이유를 전하고 Worker를 계속 쓴다', async () => {
  const pending = expect(client.scan([], [], () => {})).rejects.toMatchObject({ kind: 'failed', message: '원인' })
  await flush()
  workers[0]!.reply({ id: workers[0]!.sent[0]!.id, type: 'failed', message: '원인' })
  await pending
  void client.scan([], [], () => {})
  await flush()
  expect(workers).toHaveLength(1)
})
