// 예제를 점검해 정답과 비교하고 정확도를 Markdown으로 출력한다. 사용법: node scripts/evaluate.mjs <예제들이 있는 폴더>...
import { spawn } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const [first, ...rest] = process.argv.slice(2)
const load = async (path) => {
  const { createServer } = await import('vite')
  const server = await createServer({
    root: join(import.meta.dirname, '..'), configFile: false, logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
  })
  return server.ssrLoadModule(path)
}

if (first === '--one') {
  const { checkFixture, readExpected } = await load('/tests/helpers/fixtures.ts')
  const folder = resolve(rest[0])
  const { findings } = await checkFixture(folder)
  // Windows에서는 파이프 출력이 비동기라서 다 보낸 뒤에 끝낸다.
  await new Promise((sent) => process.stdout.write(`${JSON.stringify({ expected: readExpected(folder), findings })}\n`, sent))
  process.exit(0)
}

const runOne = (folder) => new Promise((done, fail) => {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--one', folder], { stdio: ['ignore', 'pipe', 'inherit'] })
  let out = ''
  child.stdout.on('data', (data) => { out += data })
  // Windows의 Node는 종료하다가 오류를 낼 때가 있다. 결과를 온전히 받았으면 종료 코드는 보지 않는다.
  child.on('close', () => {
    try { done(JSON.parse(out.trim().split('\n').at(-1))) } catch { fail(new Error(`${folder} 점검 실패`)) }
  })
})

const folders = [first, ...rest].flatMap((root) => readdirSync(root).sort().map((name) => ({ name: `${root.split(/[\\/]/).filter(Boolean).at(-1)}/${name}`, folder: join(root, name) })))
const cases = Array(folders.length)
let next = 0
await Promise.all(Array.from({ length: 3 }, async () => {
  while (next < folders.length) {
    const i = next++
    cases[i] = { name: folders[i].name, ...(await runOne(folders[i].folder)) }
  }
}))

const { score } = await load('/src/core/evaluate.ts')
const result = score(cases)
const ratio = ({ count, total }) => (total === 0 ? '해당 없음 (0개)' : `${Math.round((count / total) * 100)}% (${count}/${total})`)
console.log(`예제 ${cases.length}개

| 수치 | 결과 |
|---|---|
| 재현율 | ${ratio(result.recall)} |
| 정밀도 | ${ratio(result.precision)} |
| 판정 불가 비율 | ${ratio(result.inconclusive)} |
| 확인 필요가 정답인 항목 중 알린 것 | ${ratio(result.review)} |
| 확인 필요로 알린 항목 전체 | ${result.needsReview}개 |

| 규칙 | 찾음 | 놓침 | 잘못 탐지 |
|---|---|---|---|
${Object.entries(result.byRule).sort().map(([id, r]) => `| \`${id}\` | ${r.found} | ${r.missed} | ${r.wrong} |`).join('\n')}

틀린 항목: ${result.mistakes.length === 0 ? '없음' : ''}
${result.mistakes.map((m) => `- ${m.name}: \`${m.ruleId}\` ${m.target} ${m.kind === 'missed' ? `놓침 (실제 결과: ${m.actual})` : `잘못 탐지 (${m.actual})`}`).join('\n')}`)
console.error('예제별 결과')
for (const c of cases) console.error(c.name, c.findings.filter((f) => f.status !== 'passed').map((f) => `${f.id}=${f.status}`).join(' ') || '문제 없음')
process.exit(0)
