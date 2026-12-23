// 정적 빌드(out/)를 로컬에서만 여는 최소 서버. 응답 헤더는 배포와 같은 vercel.json을 쓴다.
import { createReadStream, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize, sep } from 'node:path'

const project = join(import.meta.dirname, '..')
const root = join(project, 'out')
const headers = JSON.parse(readFileSync(join(project, 'vercel.json'), 'utf8')).headers[0].headers
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
}

createServer((req, res) => {
  for (const { key, value } of headers) res.setHeader(key, value)
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const file = normalize(join(root, path.endsWith('/') ? `${path}index.html` : path))
    if (!file.startsWith(root + sep) || !statSync(file).isFile()) throw new Error('not found')
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' })
    createReadStream(file).pipe(res)
  } catch {
    res.writeHead(404).end()
  }
}).listen(4173, '127.0.0.1')
