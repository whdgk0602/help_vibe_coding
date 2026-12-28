import type { SourceFile } from '../archive/read'
import { folderOf } from '../project/detect'
import { lineAt, type Module, type Node, walk } from '../project/modules'
import type { Finding } from '../rls/types'
import { browserFiles, browserStatements } from './bundle'
import { envUses, isConfig, readConfigEnv } from './config-env'
import { renderedKeys } from './rendered'

/** 비밀 키 모양의 글자와 위치. 정규식 하나로 찾으면 'eyJ'가 반복될 때 지나치게 오래 걸린다. */
function findKeys(text: string): { value: string; index: number }[] {
  const found = [...text.matchAll(/sb_secret_[A-Za-z0-9_-]{20,}/g)].map((match) => ({ value: match[0], index: match.index }))
  if (text.includes('.eyJ'))
    for (const run of text.matchAll(/[A-Za-z0-9_.-]+/g)) {
      const parts = run[0].split('.')
      let offset = run.index
      for (let i = 0; i + 2 < parts.length; i++) {
        const start = parts[i]!.indexOf('eyJ')
        if (start >= 0 && parts[i]!.length > start + 3 && /^eyJ./.test(parts[i + 1]!) && parts[i + 2]) {
          const value = `${parts[i]!.slice(start)}.${parts[i + 1]}.${parts[i + 2]}`
          found.push({ value, index: offset + start })
          offset += parts[i]!.length + parts[i + 1]!.length + 2
          i++
        }
        offset += parts[i]!.length + 1
      }
    }
  return found.sort((a, b) => a.index - b.index)
}

const ROTATE = '코드에서 지우는 것으로 끝나지 않습니다. Supabase에서 키를 새로 만들고 이전 키를 폐기하세요.'

/** 관리자 권한을 주는 키인지. 예시 값과 공개된 로컬 개발용 키는 아니다. */
function isSecret(value: string): boolean {
  if (value.startsWith('sb_secret_')) {
    const body = value.slice(10)
    return !/your|example|placeholder|change.?me|xxxx/i.test(body) && new Set(body).size > 6
  }
  const payload = readPayload(value)
  return payload?.role === 'service_role' && payload.iss !== 'supabase-demo'
}

/** 공개해도 되는 키인지 */
const isPublicKey = (value: string) => /^sb_publishable_/.test(value) || readPayload(value)?.role === 'anon'

function readPayload(token: string): { role?: unknown; iss?: unknown } | undefined {
  // 역할이 적힌 내용은 이보다 짧을 수 없다. 키 모양이 수만 번 반복되는 파일에서 시간을 아낀다.
  const payload = token.split('.')[1] ?? ''
  if (payload.length < 20) return undefined
  try {
    const value: unknown = JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/')))
    return typeof value === 'object' && value !== null ? value : undefined
  } catch {
    return undefined
  }
}

/** 비밀 키를 가린다. 판정에서 뺀 예시 값도 모양이 같으면 가린다. */
export function maskSecrets(text: string): string {
  let masked = ''
  let at = 0
  for (const { value, index } of findKeys(text)) {
    if (index < at || !(value.startsWith('sb_secret_') || readPayload(value)?.role === 'service_role')) continue
    masked += text.slice(at, index) + (value.startsWith('sb_secret_') ? 'sb_secret_…' : 'eyJ…(service_role)')
    at = index + value.length
  }
  return masked + text.slice(at)
}

const findSecrets = (text: string) => findKeys(text).filter(({ value }) => isSecret(value)).map(({ index }) => index)

export const hasSecret = (text: string) => findSecrets(text).length > 0

/** 파일의 한 줄을 근거로 보여줄 수 있게 가리고 줄인다. */
export function excerptAt(content: string, line: number): string {
  const text = maskSecrets(content.split('\n')[line - 1] ?? '').trim()
  return text.length > 300 ? `${text.slice(0, 300)}…` : text
}

export function checkSecrets(files: SourceFile[], modules: Map<string, Module>): Finding[] {
  const findings = new Map<string, Finding>()
  const add = (rule: 'exposed' | 'public-name' | 'hardcoded', file: SourceFile, offset: number, detail: Omit<Finding, 'id' | 'ruleId' | 'location' | 'evidence'>) => {
    const line = lineAt(file.content, offset)
    const id = `secrets/${rule}:${file.path}:${line}`
    // 같은 줄은 더 심한 쪽 하나만 남긴다. 심한 규칙을 먼저 확인한다.
    if ([...findings.values()].some((f) => f.location?.file === file.path && f.location.line === line)) return
    findings.set(id, { id, ruleId: `secrets/${rule}`, location: { file: file.path, line }, evidence: [{ kind: 'code', excerpt: excerptAt(file.content, line) }], ...detail })
  }
  const exposed = (how: string): Parameters<typeof add>[3] => ({
    status: 'confirmed', severity: 'high', title: '관리자 키가 브라우저에 노출됩니다',
    impact: `누구나 이 키를 꺼내 모든 회원의 데이터를 읽고 바꿀 수 있습니다. ${how}`,
    fix: { guidance: `${ROTATE} 새 키는 NEXT_PUBLIC_이 붙지 않은 환경 변수에 넣고 서버 코드에서만 쓰세요.` },
  })

  const browser = browserFiles(modules, files)
  for (const [path, { route, kept }] of browser) {
    const module = modules.get(path)!
    for (const offset of keptSecrets(module, kept))
      add('exposed', module, offset, exposed(route.length > 1 ? `브라우저까지 이어지는 경로: ${route.join(' → ')}` : '이 파일은 브라우저로 내려갑니다.'))
  }

  const leaks = configLeaks(files, modules)
  for (const { module, offset, name, route, found, sure } of renderedKeys(modules, files, (text) => (hasSecret(text) ? 'secret' : isPublicKey(text) ? 'public' : 'other'))) {
    // 브라우저 화면 파일이 읽는 값은 브라우저에서는 비어 있지만, 서버가 처음 그린 HTML에 남는다.
    const direct = name !== undefined && browser.has(module.path)
    if (direct && leaks.some(({ config, entry }) => entry.name === name && module.path.startsWith(config.path.slice(0, config.path.lastIndexOf('/') + 1)))) continue
    const how = `${direct ? '브라우저 화면도 서버가 먼저 그려서 보내므로, ' : ''}서버가 그린 화면의 데이터에 ${name ? `${name}의 값이` : '이 키가'} 들어갑니다. 이 화면을 여는 사람은 누구나 HTML에서 꺼낼 수 있습니다. 거쳐 가는 파일: ${route.join(' → ')}`
    const instead = direct
      ? '화면에서 이 값을 지우고, 키가 필요한 일은 서버 액션이나 API에서 하세요.'
      : '키를 화면에 넘기지 마세요. 서버에서 데이터를 불러와 결과만 넘기거나, 키가 필요한 일은 서버 액션에서 하세요.'
    if (found === 'value' && sure) {
      const detail = exposed(how)
      add('exposed', module, offset, { ...detail, fix: { guidance: `${instead} ${ROTATE}` } })
    } else add('public-name', module, offset, {
      status: 'needs_review', severity: 'high', title: '비밀 키로 보이는 값을 화면에 넘깁니다',
      impact: `${how}. ${found === 'name' ? '값이 비밀 키인지는' : '실제로 화면에 들어가는지는'} 확인하지 못했습니다.`,
      fix: { guidance: `${instead} 이미 배포했다면 ${ROTATE}` },
    })
  }

  for (const file of files) {
    if (!isServedAsIs(file.path, files)) continue
    for (const offset of findSecrets(file.content)) add('exposed', file, offset, exposed('public 폴더의 파일은 누구나 그대로 받을 수 있습니다.'))
  }

  const publicValues = new Set<string>()
  for (const { config, entry, route, exposed: leaked } of leaks) {
    publicValues.add(entry.name)
    const how = `${config.path}의 env에 넣은 ${entry.name}의 값은 브라우저 코드에 그대로 들어갑니다. 이 값을 쓰는 파일: ${route.join(' → ')}`
    if (leaked) {
      const detail = exposed(how)
      add('exposed', config, entry.offset, { ...detail, fix: { guidance: `next.config의 env에서 이 값을 빼세요. ${detail.fix!.guidance}` } })
    } else if (entry.source !== 'literal') {
      add('public-name', config, entry.offset, {
        status: 'needs_review', severity: 'high', title: '비밀 키로 보이는 변수를 브라우저에서 씁니다',
        impact: `${how}. 실제로 비밀 키가 브라우저까지 가는지는 확인하지 못했습니다.`,
        fix: { guidance: `next.config의 env에서 이 값을 빼고 서버 코드에서만 쓰세요. 이미 배포했다면 ${ROTATE}` },
      })
    }
  }
  for (const file of files) {
    for (const match of file.content.matchAll(/(NEXT_PUBLIC_\w+)["']?[ \t]*[:=][ \t]*(["'`]?)([^\s"'`]+)/g)) {
      const start = file.content.lastIndexOf('\n', match.index) + 1
      if (/^\s*(#|\/\/|\*)/.test(file.content.slice(start, match.index + 1))) continue
      const [first] = findSecrets(match[3]!)
      if (first !== undefined) add('exposed', file, match.index, exposed(`${match[1]}처럼 NEXT_PUBLIC_으로 시작하는 변수의 값은 브라우저로 내려갑니다.`))
      // 공개해도 되는 키인지 알 수 없는 값은 아래에서 확인 필요로 알린다.
      if (first !== undefined || isPublicKey(match[3]!)) publicValues.add(match[1]!)
    }
  }

  for (const path of browser.keys()) {
    const module = modules.get(path)!
    if (!/NEXT_PUBLIC_\w*(SERVICE_ROLE|SECRET)/.test(module.content)) continue
    for (const statement of browserStatements(module)) walk(statement, (node) => {
      const name = node.type === 'Identifier' ? (node.name as string) : ''
      if (!/^NEXT_PUBLIC_\w*(SERVICE_ROLE|SECRET)/.test(name) || publicValues.has(name)) return
      add('public-name', module, node.start, {
        status: 'needs_review', severity: 'high', title: '비밀 키로 보이는 변수를 브라우저에서 씁니다',
        impact: `${name}에 실제 비밀 키를 넣었다면 누구나 그 값을 볼 수 있습니다. 값이 비밀 키인지는 확인하지 못했습니다.`,
        fix: { guidance: `이름에서 NEXT_PUBLIC_을 빼고 서버 코드에서만 쓰세요. 이미 배포했다면 ${ROTATE}` },
      })
    })
  }

  for (const file of files) {
    // .env에 넣은 서버용 키는 제자리에 있는 것이다. 예시 파일은 저장소에 함께 올라가므로 확인한다.
    if (/(^|\/)\.env[^/]*$/.test(file.path) && !/example|sample|template/i.test(file.path.split('/').pop()!)) continue
    for (const offset of findSecrets(file.content))
      add('hardcoded', file, offset, {
        status: 'needs_review', severity: 'medium', title: '비밀 키가 파일에 직접 적혀 있습니다',
        impact: '저장소를 볼 수 있는 사람은 이 키로 모든 회원의 데이터를 읽고 바꿀 수 있습니다.',
        fix: { guidance: `키를 환경 변수로 옮기세요. 저장소에 올린 적이 있다면 ${ROTATE}` },
      })
  }

  if (findings.size === 0 && modules.size > 0)
    return [{
      id: 'secrets/exposed', ruleId: 'secrets/exposed', status: 'passed', title: '비밀 키 노출',
      impact: `읽은 코드 파일 ${modules.size}개에서 노출된 Supabase 비밀 키를 찾지 못했습니다.`, evidence: [],
    }]
  return [...findings.values()]
}

/** 앱의 public 폴더. 앱은 package.json이 있는 폴더다. */
function isServedAsIs(path: string, files: SourceFile[]): boolean {
  const app = /^((?:[^/]+\/)*?)public\/.*\.(?:[cm]?js|json)$/i.exec(path)?.[1]
  if (app === undefined) return false
  const manifests = files.filter((file) => /(^|\/)package\.json$/.test(file.path))
  return manifests.length > 0 ? manifests.some((file) => file.path === `${app}package.json`) : !/(^|\/)(?:app|src|lib|server|pages)\//.test(app)
}

/** 실행 코드의 문자열에 든 비밀 키의 위치. 주석은 빌드할 때 빠지므로 제외한다. */
function keptSecrets(module: Module, kept: Node[]): number[] {
  const offsets: number[] = []
  // 대부분의 파일에는 키가 없다. 구문 트리를 훑는 것보다 원문을 먼저 보는 것이 빠르다.
  if (!hasSecret(module.content)) return offsets
  for (const root of kept) walk(root, (node) => {
    if (/^(StringLiteral|TemplateElement|JSXText)$/.test(node.type))
      for (const offset of findSecrets(module.content.slice(node.start, node.end))) offsets.push(node.start + offset)
  })
  return offsets
}

/** next.config의 env를 거쳐 브라우저 코드에 들어가는 값 */
function configLeaks(files: SourceFile[], modules: Map<string, Module>) {
  const configs = [...modules.values()].filter(({ path }) => isConfig(path))
  const folders = new Set(files.filter(({ path }) => isConfig(path)).map(({ path }) => folderOf(path)))
  /** 파일이 속한 앱의 폴더 */
  const appOf = (path: string) => {
    for (let folder = folderOf(path); ; folder = folderOf(folder)) if (folders.has(folder) || !folder) return folder
  }
  return configs.flatMap((config) => {
    const secrets = readConfigEnv(config, files).map((entry) => ({ entry, secret: hasSecret(entry.text) }))
      .filter(({ entry, secret }) => secret || (entry.source !== 'literal' && !isPublicKey(entry.text) && /SERVICE_ROLE|SECRET/.test(`${entry.name} ${entry.from}`)))
    if (secrets.length === 0) return []
    const browser = browserFiles(modules, files, (path) => appOf(path) === folderOf(config.path))
    const uses = [...browser].map(([path, { route, kept }]) => ({ route, names: envUses(modules.get(path)!, kept) }))
    return secrets.flatMap(({ entry, secret }) => {
      const use = uses.find(({ names }) => names.get(entry.name)) ?? uses.find(({ names }) => names.has(entry.name))
      return use ? [{ config, entry, route: use.route, exposed: secret && use.names.get(entry.name) === true }] : []
    })
  })
}
