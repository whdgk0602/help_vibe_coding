// 실제 프로젝트로 엔진을 시험한다. 사용법: node scripts/try-projects.mjs <프로젝트 ZIP이나 SQL 폴더들이 있는 폴더> [--detail | --code]
// --code는 DB 점검을 건너뛴다.
// 프로젝트 이름은 출력하지 않고 번호로만 표시한다.
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const LIMIT_MS = 180_000
const [folder, flag, parentFlag] = process.argv.slice(2)

if (flag === '--one') {
  const { createServer } = await import('vite')
  const server = await createServer({
    root: join(import.meta.dirname, '..'), configFile: false, logLevel: 'error',
    server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
  })
  const { scan } = await server.ssrLoadModule('/src/core/rls/scan.ts')
  const { splitSql } = await server.ssrLoadModule('/src/core/rls/split.ts')
  const { analyze } = await server.ssrLoadModule('/src/core/analyze.ts')
  const started = performance.now()
  const project = folder.endsWith('.zip') ? analyze(new Uint8Array(readFileSync(folder))) : undefined
  const codeSeconds = Math.round((performance.now() - started) / 100) / 10
  const files = project?.migrations ?? readdirSync(folder).filter((f) => f.endsWith('.sql')).map((path) => ({ path, content: readFileSync(join(folder, path), 'utf8') }))
  const result = parentFlag === '--code' ? { findings: [], failures: [] } : await scan(files)
  const count = (status) => result.findings.filter((f) => f.status === status).length
  const code = (project?.findings ?? []).reduce((all, f) => ({ ...all, [`${f.ruleId} ${f.status}`]: (all[`${f.ruleId} ${f.status}`] ?? 0) + 1 }), {})
  console.log(JSON.stringify({
    ...(project && { code, codeSeconds }),
    files: files.length, statements: files.reduce((n, f) => n + splitSql(f.content).length, 0),
    failed: result.failures.filter((f) => f.scope !== 'ignored').length, ignored: result.failures.filter((f) => f.scope === 'ignored').length,
    wholeProject: result.failures.some((f) => f.scope === 'all'),
    reproduced: count('reproduced'), needsReview: count('needs_review'), passed: count('passed'), inconclusive: count('inconclusive'),
    seconds: Math.round((performance.now() - started) / 100) / 10,
    detail: {
      notes: project?.notes,
      code: project?.findings.filter((f) => f.status !== 'passed').map((f) => `${f.status} ${f.id} ${f.location?.line ?? ''} | ${f.impact.slice(0, 260)} | ${f.evidence[0]?.excerpt ?? ''}`),
      failures: result.failures.map((f) => ({ code: f.code, scope: f.scope, at: `${f.file}:${f.line}`, message: f.message.slice(0, 160) })),
      findings: result.findings.filter((f) => f.status !== 'passed').map((f) => `${f.status} ${f.id} | ${f.impact.slice(0, 200)}`),
    },
  }))
  process.exit(0)
}

const runOne = (path) => new Promise((done) => {
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), path, '--one', flag ?? ''], { stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  let err = ''
  child.stdout.on('data', (data) => { out += data })
  child.stderr.on('data', (data) => { err += data })
  const timer = setTimeout(() => { err = '시간 초과'; child.kill() }, LIMIT_MS)
  child.on('close', () => {
    clearTimeout(timer)
    try { done(JSON.parse(out.trim().split('\n').at(-1))) } catch { done({ crashed: err.trim().slice(-300) || '알 수 없음' }) }
  })
})

const projects = readdirSync(resolve(folder), { withFileTypes: true }).filter((d) => d.isDirectory() || d.name.endsWith('.zip')).map((d) => join(resolve(folder), d.name)).sort()
const results = Array(projects.length)
let next = 0
await Promise.all(Array.from({ length: 3 }, async () => {
  while (next < projects.length) {
    const i = next++
    results[i] = await runOne(projects[i])
  }
}))
results.forEach(({ detail, ...summary }, i) => {
  console.log(`${i + 1}번`, JSON.stringify(summary))
  if (flag && detail) console.log(JSON.stringify(detail, null, 1))
})
