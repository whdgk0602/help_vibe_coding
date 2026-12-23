import { Inflate } from 'fflate'
import { AnalyzeError } from '../errors'
import { LIMITS } from './limits'

export interface SourceFile {
  /** '/'로 구분한 경로 */
  path: string
  content: string
}

export { LIMITS }

const READ = /(?:\.(?:[cm]?[jt]s|[jt]sx|sql|json)|(?:^|\/)\.env[^/]*)$/i
const NEVER = /(?:^|\/)(?:node_modules|\.next|\.vercel|\.open-next|\.git|__MACOSX)\/|(?:^|\/)\._[^/]*$/
const OUTPUT = /^(?:dist|build|out|coverage)$/

/** 입력을 조금씩 넣어, 한 번에 풀리는 양이 1MB 남짓을 넘지 않게 한다. */
const CHUNK = 1024

interface Entry {
  path: string
  flags: number
  method: number
  compressed: number
  size: number
  offset: number
}

/** ZIP에서 점검에 쓰는 글자 파일만 읽는다. skipped는 읽어야 했지만 읽지 못한 파일, excluded는 건너뛴 빌드 결과 폴더 */
export function readArchive(data: Uint8Array, limits = LIMITS): { files: SourceFile[]; skipped: string[]; excluded: string[] } {
  if (data.length > limits.compressed) throw new AnalyzeError('too-large')
  const entries = listEntries(data, limits.files)
  if (entries.some(({ path }) => isUnsafe(path))) throw new AnalyzeError('unsafe-path')
  if (entries.some(({ flags }) => flags & 1)) throw new AnalyzeError('encrypted')

  const files: SourceFile[] = []
  const skipped: string[] = []
  const excluded = new Set<string>()
  const packages = new Set(entries.flatMap(({ path }) => (/(^|\/)package\.json$/.test(path) ? [path.slice(0, -'package.json'.length)] : [])))
  let unpacked = 0
  for (const entry of entries) {
    if (!READ.test(entry.path) || NEVER.test(entry.path)) continue
    const output = outputFolder(entry.path, packages)
    if (output !== undefined) {
      excluded.add(output)
      continue
    }
    const isSql = /\.sql$/i.test(entry.path)
    const bytes = unpack(data, entry, isSql ? Infinity : limits.file, (size) => {
      unpacked += size
      if (unpacked > limits.unpacked) throw new AnalyzeError('too-large')
    })
    const content = bytes && decode(bytes, isSql)
    if (content === undefined) skipped.push(entry.path)
    else files.push({ path: entry.path, content })
  }
  return { files, skipped, excluded: [...excluded] }
}

function isUnsafe(path: string): boolean {
  return path.startsWith('/') || /^[a-z]:/i.test(path) || path.includes('\0') || path.split('/').includes('..')
}

/** 빌드 결과 폴더. ZIP의 맨 위나 package.json 옆에 있을 때만 그렇게 본다. lib/build는 직접 쓴 코드일 수 있다. */
function outputFolder(path: string, packages: Set<string>): string | undefined {
  const folders = path.split('/').slice(0, -1)
  const at = folders.findIndex((name, i) => OUTPUT.test(name) && (i === 0 || packages.has(`${folders.slice(0, i).join('/')}/`)))
  return at < 0 ? undefined : folders.slice(0, at + 1).join('/')
}

/** 목록은 파일 끝의 중앙 디렉터리에서 읽는다. */
function listEntries(data: Uint8Array, maxFiles: number): Entry[] {
  const view = new DataView(data.buffer, data.byteOffset, data.length)
  let end = data.length - 22
  while (end >= 0 && end >= data.length - 22 - 0xffff && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0 || end < data.length - 22 - 0xffff) throw new AnalyzeError('not-zip')

  const total = view.getUint16(end + 10, true)
  if (total > maxFiles) throw new AnalyzeError('too-many')
  const entries: Entry[] = []
  let at = view.getUint32(end + 16, true)
  for (let i = 0; i < total; i++) {
    if (at + 46 > end || view.getUint32(at, true) !== 0x02014b50) throw new AnalyzeError('not-zip')
    const nameEnd = at + 46 + view.getUint16(at + 28, true)
    if (nameEnd > end) throw new AnalyzeError('not-zip')
    const path = new TextDecoder().decode(data.subarray(at + 46, nameEnd)).replaceAll('\\', '/')
    if (!path.endsWith('/') || isUnsafe(path))
      entries.push({
        path, flags: view.getUint16(at + 8, true), method: view.getUint16(at + 10, true),
        compressed: view.getUint32(at + 20, true), size: view.getUint32(at + 24, true), offset: view.getUint32(at + 42, true),
      })
    at = nameEnd + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  // 목록에 적힌 수보다 파일이 더 있으면 빠뜨린 채 점검하게 된다.
  if (at !== end && !(at + 4 <= end && [0x06064b50, 0x05054b50].includes(view.getUint32(at, true)))) throw new AnalyzeError('not-zip')
  return entries
}

/** 헤더의 크기를 믿지 않고 실제로 푼 양을 센다. max를 넘으면 그만 풀고 undefined */
function unpack(data: Uint8Array, entry: Entry, max: number, onSize: (size: number) => void): Uint8Array | undefined {
  const view = new DataView(data.buffer, data.byteOffset, data.length)
  const { offset } = entry
  if (offset + 30 > data.length || view.getUint32(offset, true) !== 0x04034b50) throw new AnalyzeError('not-zip')
  const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true)
  const input = data.subarray(start, start + entry.compressed)
  if (input.length !== entry.compressed || (entry.method !== 0 && entry.method !== 8)) throw new AnalyzeError('not-zip')

  const chunks: Uint8Array[] = []
  let size = 0
  const add = (chunk: Uint8Array) => {
    size += chunk.length
    onSize(chunk.length)
    if (size <= max) chunks.push(chunk)
  }
  if (entry.method === 0) add(input)
  else {
    const inflate = new Inflate(add)
    try {
      for (let i = 0; i < input.length && size <= max; i += CHUNK) inflate.push(input.subarray(i, i + CHUNK), i + CHUNK >= input.length)
    } catch (error) {
      throw error instanceof AnalyzeError ? error : new AnalyzeError('not-zip')
    }
  }
  if (size > max) return undefined
  if (size !== entry.size) throw new AnalyzeError('not-zip')
  const bytes = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    bytes.set(chunk, at)
    at += chunk.length
  }
  return bytes
}

/** 깨진 글자는 SQL의 주석이나 데이터에만 있다고 보고, SQL은 읽을 수 있는 만큼 읽는다. */
function decode(bytes: Uint8Array, lenient: boolean): string | undefined {
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : undefined
  try {
    return new TextDecoder(utf16 ?? 'utf-8', { fatal: !lenient }).decode(bytes)
  } catch {
    return undefined
  }
}
