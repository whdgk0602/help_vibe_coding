# 뚫어봄 ZIP과 코드 점검 (M3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 자기 프로젝트 ZIP을 올리면 브라우저 안에서 RLS, 비밀 키, 로그인 확인 없는 서버 진입점을 점검한다.

**Architecture:** 새 분석 Worker가 ZIP을 스트리밍으로 풀고 코드를 분석해, SQL 파일과 값이 가려진 `Finding[]`만 돌려준다. SQL은 기존 DB Worker가 맡는다. 화면은 두 결과를 합쳐 M2의 결과·상세 화면에 보여준다.

**Tech Stack:** 기존 + `fflate` 0.8.4(MIT), `@babel/parser` 8.1.9(MIT), `@electric-sql/pglite-pgvector` 0.2.0(Apache-2.0). 버전을 고정한다.

**Spec:** `SPEC.md` 4.1, 4.2, 5, 6.2, 6.3, 7장. 엔진과 화면의 기존 결정은 `DECISIONS.md`

## 사전 검증 결과 (2026-12-23, Node)

| 확인한 것 | 결과 | 결정 |
|---|---|---|
| pgvector | 확장 생성, `hnsw` 인덱스, 거리 계산, 스냅샷 복원 모두 동작. 패키지 약 75KB | 추가한다 |
| `unzipSync`와 크기를 속인 ZIP | 실제 30,000,000바이트가 헤더 값인 10바이트로 **조용히 잘림** | 쓰지 않는다. 스트리밍 `Unzip`으로 실제 바이트를 센다 |
| 스트리밍 중단 | 5MB 한도에서 5.2MB에 멈춤 | 한도를 넘으면 `terminate()` |
| 파서 크기 | `typescript` 8.9MB, `@babel/parser` 0.5MB | 타입 정보가 필요 없으므로 `@babel/parser` |

공식 문서에서 확인한 것:
- Supabase 키: `sb_publishable_`은 공개용, `sb_secret_`은 서버용. 이전 `anon`, `service_role` 키는 JWT다. ([API keys](https://supabase.com/docs/guides/getting-started/api-keys))
- 서버 인증 확인: 기본은 `getClaims()`, `getUser()`도 가능하다. 서버 코드에서 `getSession()`을 믿으면 안 된다. ([Creating a client](https://supabase.com/docs/guides/auth/server-side/creating-a-client?queryGroups=framework&framework=nextjs), [Advanced guide](https://supabase.com/docs/guides/auth/server-side/advanced-guide))
- Next.js 16에서 `middleware`는 `proxy`로 바뀌었다. 유일한 권한 확인으로 쓰지 말라고 안내한다. ([Proxy](https://nextjs.org/docs/app/getting-started/proxy.md))

## Global Constraints

- 한도: 압축 20MB, 해제 후 100MB, 파일 5,000개. 헤더가 아니라 실제로 푼 바이트로 세며 푸는 도중에 멈춘다.
- `../`, 절대 경로, 드라이브 경로, 역슬래시 경로가 있으면 ZIP 전체를 거부한다.
- 제외: `node_modules`, `.next`, `.git`, `dist`, `build`, `out`, `coverage`, 바이너리. 제외한 파일도 개수 한도에는 센다.
- 업로드한 코드는 실행하지 않는다. 읽고 파싱만 한다. SQL만 격리 DB에서 실행한다.
- **비밀 키 원문은 분석 Worker 밖으로 나가지 않는다.** `Finding`, 오류 문구, 콘솔 어디에도 넣지 않는다. 표시 형식은 앞 10자와 `…`다. JWT는 `eyJ…(service_role)`로만 표시한다.
- 분석하지 못한 파일은 통과로 세지 않고 `inconclusive`로 남긴다.
- 서버 진입점 점검은 `needs_review`까지만 쓴다. `confirmed`는 비밀 키에만 쓴다.
- 결과 상단의 `확인됨`은 1개 이상일 때만 `재현됨` 옆에 따로 표시한다.
- 고정 문구: 보조 버튼 "내 프로젝트 ZIP 올리기", 안내 "코드는 이 브라우저 안에서만 분석됩니다."
- `holdout`과 정확도 수치, Markdown 내보내기, 배포는 M4다.

## Review Focus

- 저장소를 GitHub에서 받은 ZIP은 최상위 폴더가 하나 더 있다 → 경로를 벗겨 정상 인식한다. (Task 3)
- 모노레포라 `supabase/migrations`가 여럿이다 → 하나만 점검하고, 점검하지 않은 폴더를 결과에 알린다. (Task 3)
- 마이그레이션이 없고 코드만 있다 → 코드 점검은 하고, RLS는 "판정 불가"로 알린다. (Task 3, 7)
- 키가 예시 값(`sb_secret_xxxx`, `your-service-role-key`)이다 → 보고하지 않는다. (Task 4)
- 인증 확인이 직접 만든 함수 안에 있다(`await requireUser()`) → import를 따라가 확인한다. (Task 5)

## 파일 구조

```text
src/core/archive/read.ts      ZIP → 텍스트 파일 목록
src/core/project/detect.ts    프로젝트 인식, SQL 폴더 선택
src/core/project/modules.ts   파싱, import 해석
src/core/rules/secrets.ts     비밀 키 규칙
src/core/rules/entries.ts     서버 진입점 규칙
src/core/analyze.ts           위를 묶어 Analysis 생성
src/workers/code.worker.ts    분석 Worker
src/flow/code-client.ts       분석 Worker와 통신
```

---

### Task 1: pgvector와 긴 작업의 제한 시간

**Files:** Modify `src/core/rls/migrate.ts`, `scan.ts`, `seed.ts`, `attack.ts`, `src/flow/protocol.ts`, `engine-client.ts`, `state.ts`, `src/workers/db.worker.ts` · Test `tests/unit/realistic.test.ts`, `tests/unit/engine-client.test.ts`

**Interfaces — Produces:**
- `onProgress(step: Step, done?: number, total?: number)`. `migrate`는 문장 수, `seed`와 `attack`은 테이블 수를 센다. 전송은 최대 초당 5번이다.
- `EngineClient(createWorker, { idleMs = 60_000, totalMs = 300_000 })`

고정 60초로는 큰 프로젝트가 끝나지 못한다. 진행 소식이 60초 동안 없거나 전체 5분이 지나면 중단한다. 무한 반복 SQL은 여전히 60초 안에 멈춘다.

- [ ] **Step 1: 실패하는 테스트**

```ts
test('pgvector를 쓰는 테이블도 판정한다', async () =>
  expect(await statuses(`create extension if not exists vector with schema extensions;
    create table docs(id serial primary key, user_id uuid not null references auth.users, phone text, embedding vector(3) not null);
    create index on docs using hnsw (embedding vector_cosine_ops);`)).toMatchObject({ 'rls/read:docs': 'reproduced' }))
```

`engine-client.test.ts`: `idleMs` 안에 진행 소식이 계속 오면 끊기지 않는다 / 소식이 끊기면 `timeout` / 소식이 와도 `totalMs`를 넘으면 `timeout`.

기존 테스트 가운데 `vector`가 **없다고 가정한** 것(`realistic.test.ts`의 `embeddings` inconclusive, `block.test.ts`의 EXCEPTION)은 지원하지 않는 확장인 `postgis`로 바꾼다. 확인하려는 내용(미지원 확장이 다른 테이블을 막지 않음, 삼킨 실패를 기록함)은 그대로다.

- [ ] **Step 2:** `npx vitest run tests/unit/realistic.test.ts tests/unit/engine-client.test.ts` → 새 테스트 FAIL
- [ ] **Step 3:** 구현. 시드 값은 `vector(n)`이면 `[1,0,…]`(n개), 최대 2,000차원. 차원이 없으면 3개로 한다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** `git commit -m "feat: support pgvector and progress-based timeout"`

### Task 2: ZIP 읽기

**Files:** Create `src/core/archive/read.ts` · Test `tests/unit/archive.test.ts`

**Interfaces — Produces:**
```ts
export interface SourceFile { path: string; content: string }   // '/' 구분, UTF-8
export type ArchiveErrorKind = 'not-zip' | 'too-large' | 'too-many' | 'unsafe-path' | 'encrypted'
export class ArchiveError extends Error { kind: ArchiveErrorKind }
export const LIMITS = { compressed: 20 * 1024 ** 2, unpacked: 100 * 1024 ** 2, files: 5000, file: 2 * 1024 ** 2 }
export function readArchive(data: Uint8Array, limits = LIMITS): { files: SourceFile[]; skipped: string[] }
```
읽는 파일: `.ts .tsx .js .jsx .mjs .cjs .sql .json .env*`. 2MB를 넘거나 UTF-8이 아니면 `skipped`에 넣는다.

- [ ] **Step 1: 실패하는 테스트** (`fflate`의 `zipSync`로 ZIP을 만든다)
  - 정상 ZIP에서 `src/a.ts`, 한글 파일명을 읽는다. `node_modules/x.js`, `.git/config`, `a.png`는 읽지 않는다.
  - ZIP이 아닌 바이트, 중간에 잘린 ZIP → `not-zip`
  - `../a.sql`, `/a.sql`, `C:\a.sql`, `a\..\b.sql` → `unsafe-path`
  - 중앙 디렉터리의 크기를 10으로 고친 큰 파일 → `too-large`이고, 푼 양이 한도 + 1MB를 넘지 않는다.
  - 제외 폴더의 파일을 포함해 5,001개 → `too-many`
  - 암호 표시(일반 목적 비트 0)가 켜짐 → `encrypted`
  - ZIP 안의 `__proto__/a.ts`가 객체를 오염시키지 않는다.
- [ ] **Step 2:** 실행 → FAIL (모듈 없음)
- [ ] **Step 3:** `readArchive` 구현. `Unzip`에 64KB씩 넣고 `ondata`에서 센다. 이름 검사는 파일 내용을 풀기 전에 한다.
- [ ] **Step 4:** 실행 → PASS
- [ ] **Step 5:** `git commit -m "feat: read ZIP with enforced limits"`

### Task 3: 프로젝트 인식과 import 관계

**Files:** Create `src/core/project/detect.ts`, `src/core/project/modules.ts` · Test `tests/unit/project.test.ts`

**Interfaces — Produces:**
```ts
export interface ProjectInfo {
  name: string                 // package.json의 name, 없으면 폴더명, 그것도 없으면 '내 프로젝트'
  root: string                 // 앱 폴더. '' 또는 'apps/web/'
  migrations: SqlFile[]        // 원본 경로 유지
  otherMigrationDirs: string[] // 점검하지 않은 폴더
}
export function detectProject(files: SourceFile[]): ProjectInfo | null   // null: 지원하지 않는 프로젝트

export interface Module { path: string; ast: File; directive?: 'use client' | 'use server'; imports: ImportRef[] }
export interface ImportRef { source: string; resolved?: string; names: string[] }  // 타입 전용 import는 넣지 않는다
export function loadModules(files: SourceFile[], root: string): { modules: Map<string, Module>; unparsed: string[] }
```
- `next` 의존성이 있는 `package.json`이나 `supabase/migrations/*.sql` 중 하나라도 있으면 지원한다.
- `migrations` 바로 아래의 `.sql`만 쓴다. 폴더가 여럿이면 앱 폴더에 가까운 것, 같으면 파일이 많은 것을 고른다.
- 해석: 상대 경로, `tsconfig.json`/`jsconfig.json`의 `baseUrl`과 `paths`(주석 허용, `extends`는 따라가지 않음), 확장자와 `index` 생략, `import()`, `require('…')`, `export … from`.

- [ ] **Step 1: 실패하는 테스트:** 최상위 폴더가 있는 ZIP / 모노레포에서 폴더 선택과 `otherMigrationDirs` / 코드만 있음 / SQL만 있음 / 둘 다 없으면 `null` / `@/lib/a` 해석 / `import type` 제외 / 순환 import / 문법 오류 파일은 `unparsed`
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현. 파서 옵션은 `sourceType: 'unambiguous'`, `plugins: ['typescript', 'jsx', 'decorators']`. `.ts`에서는 `jsx`를 뺀다.
- [ ] **Step 4:** 실행 → PASS
- [ ] **Step 5:** `git commit -m "feat: detect project and resolve imports"`

### Task 4: 비밀 키 규칙

**Files:** Create `src/core/rules/secrets.ts` · Test `tests/unit/secrets.test.ts`

**Interfaces — Consumes:** `Module`, `SourceFile` · **Produces:** `checkSecrets(files: SourceFile[], modules: Map<string, Module>): Finding[]`

| 상황 | 상태 | `ruleId` |
|---|---|---|
| 비밀 키가 `"use client"`에서 닿는 파일에 있음 | `confirmed`, 높음 | `secrets/exposed` |
| `NEXT_PUBLIC_` 변수의 값이 비밀 키 (`.env*`, 코드) | `confirmed`, 높음 | `secrets/exposed` |
| 이름이 `NEXT_PUBLIC_…(SERVICE_ROLE\|SECRET)`인 변수를 브라우저 코드가 사용하지만 값은 없음 | `needs_review`, 높음 | `secrets/public-name` |
| 서버 코드나 SQL에 비밀 키를 직접 적음 | `needs_review`, 중간 | `secrets/hardcoded` |
| 위에 해당 없음 | `passed` 1개 | `secrets/exposed` |

- 비밀 키: `sb_secret_` 뒤에 20자 이상, 또는 payload의 `role`이 `service_role`인 JWT. 서명은 확인하지 않는다.
- 같은 글자가 대부분인 값이나 `your`, `example`, `xxxx`가 든 값은 예시로 보고 넘긴다. 로컬 개발용으로 공개된 Supabase 기본 키(`iss`가 `supabase-demo`)도 넘긴다.
- `"use server"` 파일은 브라우저에서 import해도 코드가 포함되지 않으므로 그 지점에서 추적을 멈춘다. `server-only`를 import한 파일도 멈춘다.
- 안내에는 항상 "코드에서 지우는 것으로 끝나지 않습니다. Supabase에서 키를 새로 만들고 이전 키를 폐기하세요."를 넣는다.
- 근거에는 브라우저까지 이어지는 import 경로를 넣는다.

- [ ] **Step 1: 실패하는 테스트:** 표의 다섯 줄 각각 / 클라이언트 → 유틸 → 키 파일 두 단계 추적 / `"use server"`와 `server-only`에서 멈춤 / publishable·anon 키 미보고 / 예시 값과 `supabase-demo` 미보고 / 템플릿 문자열과 주석 안의 키도 찾음 / **`JSON.stringify(findings)`에 키 원문이 없음**
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** 실행 → PASS
- [ ] **Step 5:** `git commit -m "feat: find exposed secret keys"`

### Task 5: 로그인 확인이 없는 서버 진입점

**Files:** Create `src/core/rules/entries.ts` · Test `tests/unit/entries.test.ts`

**Interfaces — Consumes:** `Module` · **Produces:** `checkEntries(modules: Map<string, Module>, root: string): Finding[]`. id는 `entry/no-auth:<경로>#<함수>`

- **진입점:** `app/**/route.*`가 내보낸 `GET POST PUT PATCH DELETE`, `pages/api/**`의 기본 내보내기, `"use server"` 파일이 내보낸 함수, 함수 안에 `"use server"`가 있는 함수. `src/` 아래도 같다.
- **위험 동작:** Supabase 클라이언트의 `.insert/.update/.upsert/.delete/.rpc`(`.from(…)` 뒤에 이어진 호출만), 비밀 키 환경 변수나 `auth.admin`을 쓰는 관리자 클라이언트. 진입점과, 거기서 호출하는 프로젝트 함수를 3단계까지 따라간다.
- **인증으로 인정:** `auth.getUser()`, `auth.getClaims()`, `getServerSession()`, `auth()`(`@clerk/*`, `next-auth`, `@/auth`), `currentUser()`, 웹훅의 `constructEvent`나 `createHmac`/`timingSafeEqual`, `CRON_SECRET`처럼 환경 변수와 `authorization` 헤더를 비교. 위험 동작보다 앞에 있고 결과를 조건이나 값으로 써야 한다.
- **인정하지 않음:** `auth.getSession()`만 사용. 이때는 `getClaims()`나 `getUser()`로 바꾸라고 안내한다.
- **`proxy.ts`/`middleware.ts`에서만 확인:** `needs_review`를 유지하되 심각도를 낮음으로 하고 "진입점 안에서도 확인하세요"라고 안내한다.
- 로그인, 가입, 로그아웃처럼 `auth.signIn*`, `signUp`, `signOut`, `exchangeCodeForSession`만 하는 진입점은 대상이 아니다.
- 인증이 없으면 `needs_review`, 중간. 일반 클라이언트면 "RLS가 올바르면 막힐 수 있습니다", 관리자 클라이언트면 "RLS를 우회하므로 이 확인이 유일한 방어입니다"라고 구분해 알린다.
- 진입점은 있지만 문제가 없으면 `passed` 1개. 따라가던 파일을 파싱하지 못했으면 그 진입점은 `inconclusive`다.

- [ ] **Step 1: 실패하는 테스트:** 위 목록의 항목마다 하나 / 인증이 위험 동작 뒤에 있음 / `getUser()` 결과를 쓰지 않음 / import한 `requireUser()` 안의 인증 / `Array.prototype.delete`가 아닌 `map.delete()` 미탐지 / 어떤 결과도 `reproduced`, `confirmed`가 아님
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** 실행 → PASS
- [ ] **Step 5:** `git commit -m "feat: review server entries without auth checks"`

### Task 6: 분석 Worker와 흐름

**Files:** Create `src/core/analyze.ts`, `src/workers/code.worker.ts`, `src/flow/code-client.ts` · Modify `src/flow/state.ts`, `src/flow/protocol.ts` · Test `tests/unit/analyze.test.ts`, `tests/unit/state.test.ts`

**Interfaces — Produces:**
```ts
export interface Analysis {
  name: string; migrations: SqlFile[]; findings: Finding[]
  notes: string[]   // 점검하지 않은 폴더, 건너뛴 파일 수
}
export type AnalyzeErrorKind = ArchiveErrorKind | 'unsupported'
export function analyze(data: Uint8Array, onProgress?: (step: 'read' | 'code') => void): Analysis
export function analyzeZip(file: File, onProgress): { result: Promise<Analysis>; cancel(): void }
```
- 분석 Worker는 업로드마다 새로 만들고 끝나면 종료한다. 메모리가 남지 않는다. 제한 시간은 60초다.
- `Step`에 `'read' | 'code'`를 더한다. 예제 체험에서는 두 단계를 보여주지 않는다.
- 상태에 `codeFindings`와 `notes`를 추가한다. 화면은 `[...codeFindings, ...scan.findings]`를 상태 순서로 정렬해 쓴다. 다시 점검해도 `codeFindings`는 유지한다.
- 마이그레이션이 없으면 DB Worker를 부르지 않고 `rls/none` `inconclusive` 1개를 넣는다. DB 점검이 실패해도 코드 결과는 보여주고, 실패 이유를 `rls/failed` `inconclusive`로 남긴다.

- [ ] **Step 1: 실패하는 테스트:** 정상 ZIP → 이름, SQL, 결과 / 지원하지 않는 ZIP → `unsupported` / 파싱 실패 파일 → `code/unparsed` `inconclusive` / DB 실패 뒤에도 코드 결과 유지 / 정렬 순서
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3:** 구현
- [ ] **Step 4:** 실행 → PASS
- [ ] **Step 5:** `git commit -m "feat: analyze uploaded project in worker"`

### Task 7: 업로드 화면

**Files:** Modify `src/ui/{App,StartScreen,ProgressScreen,ResultScreen,DetailScreen,labels}` · Create `tests/e2e/upload.spec.ts`

- 시작: "내 프로젝트 ZIP 올리기" 버튼과 파일 선택. 시작 화면 전체에 끌어다 놓을 수 있다. 버튼 아래에 "최대 20MB. node_modules와 .next는 빼고 압축하세요."
- 오류 문구:
  - `not-zip` "ZIP 파일을 열 수 없습니다. 압축을 다시 만들어 올려 주세요."
  - `too-large` "파일이 너무 큽니다. node_modules와 .next를 빼고 다시 압축해 주세요. (압축 20MB, 해제 후 100MB까지)"
  - `too-many` "파일이 5,000개를 넘습니다. node_modules와 .next를 빼고 다시 압축해 주세요."
  - `unsafe-path` "안전하지 않은 경로가 들어 있어 열지 않았습니다."
  - `encrypted` "암호가 걸린 ZIP은 열 수 없습니다."
  - `unsupported` "Next.js 앱이나 supabase/migrations 폴더를 찾지 못했습니다."
- 진행: 단계 옆에 "1,204 / 3,455"처럼 개수를 보여준다. 단계가 바뀔 때만 `aria-live`로 알린다.
- 결과: `notes`는 목록 아래 "점검하지 않은 것"에 둔다. RLS 이외 항목의 상세는 코드 근거와 고치는 방법만 보여준다.
- [ ] **Step 1: 실패하는 E2E** (ZIP은 테스트에서 `zipSync`로 만든다)
  - 취약한 프로젝트 업로드 → `재현됨`, `확인됨`, `확인 필요`가 나오고 재검증까지 된다. 화면 HTML에 키 원문이 없다.
  - 코드만 있는 프로젝트 → RLS `판정 불가`와 코드 결과가 함께 나온다.
  - ZIP이 아닌 파일 → 문구가 나오고 다시 올릴 수 있다. 같은 파일을 다시 골라도 동작한다.
  - 분석 중 취소, 끌어다 놓기, 키보드만으로 업로드, 360px에서 넘치지 않음
  - 파일명과 테이블명에 `<img src=x onerror=…>`를 넣어도 글자로만 보인다.
- [ ] **Step 2:** `npm run build && npx playwright test upload` → FAIL
- [ ] **Step 3:** 구현하고 1280px, 360px 화면을 눈으로 확인한다.
- [ ] **Step 4:** 같은 명령 → PASS
- [ ] **Step 5:** `git commit -m "feat: upload project ZIP"`

### Task 8: 전송 차단 확인과 공개 프로젝트 시험

**Files:** Modify `tests/e2e/privacy.spec.ts`, `scripts/try-migrations.mjs`, `DECISIONS.md`, `docs/PROGRESS.md`

- [ ] **Step 1:** 업로드부터 재검증까지 하는 동안 요청이 같은 주소의 `GET`뿐이고, 저장소와 쿠키가 비어 있으며, 분석 Worker의 외부 요청도 막히는지 E2E로 확인한다. ZIP 안에 표식 문자열을 넣어 어떤 요청 주소에도 없는지 본다.
- [ ] **Step 2:** M2 때처럼 공개 저장소 10개를 **소스 ZIP으로** 저장소 밖 임시 폴더에 받아 `analyze`와 `scan`을 돌린다. 받은 코드는 실행하지 않고 커밋하지 않는다. 저장소 이름, 찾은 키와 취약점은 기록하지 않으며, 키를 써 보지 않는다.
- [ ] **Step 3:** `confirmed`와 `needs_review`를 코드로 읽어 맞는지 확인한다. 규칙 잘못이면 최소 예제로 줄여 실패하는 테스트를 추가하고 고친다. 범위를 넓혀야 하는 것은 보고만 한다.
- [ ] **Step 4:** `DECISIONS.md`에 합계와 한계를 적는다. `npm test`, `npm run build`, `npm run test:e2e` 전체 통과.
- [ ] **Step 5:** `git commit -m "test: verify upload privacy and try public projects"`

## 완료 후

M3 전체를 독립 검토 한 번 받고, 심각·중요 지적을 테스트부터 추가해 고친 뒤 멈추고 보고한다. 배포는 M4에서 사용자 확인을 받고 한다.
