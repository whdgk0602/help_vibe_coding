# 다른 파일을 거쳐 브라우저에 가는 비밀 키 Implementation Plan

> 실행할 때 superpowers:executing-plans로 작업을 하나씩 진행한다. 단계는 체크박스로 표시한다.

**Goal:** `next.config`의 `env`나 함께 내보내는 파일을 거쳐 브라우저에 들어가는 비밀 키를 `확인됨`으로 찾고, 빌드에서 빠지는 키는 `확인됨`으로 알리지 않는다.

**Architecture:** 파일마다 "브라우저에 남는 구문"을 계산한다. 쓰는 이름에서 이어지는 선언과, 불러오기만 해도 실행되는 구문만 남는다. 쓰지 않는 다시 내보내기도 대상 파일의 실행 구문은 남는 것으로 본다. `next.config`의 `env`는 이름과 값의 출처를 읽어, 남는 구문에서 그 이름을 쓸 때만 알린다.

**Tech Stack:** 기존과 같음. 새 의존성 없음

**Spec:** `SPEC.md` 2(원칙 1, 2), 6.2장

## 지금의 문제

여섯 번의 평가에서 놓친 비밀 키는 모두 7건이다. `next.config`의 `env`가 4건, 함께 내보내기가 2건, 화면에 넘긴 속성이 1건이다.

가짜 키를 넣은 50가지 모양의 앱을 Next.js 16.5.3으로 실제로 빌드하고, 브라우저로 내려가는 JS에서 키를 찾아 점검기의 결과와 비교했다(2026-12-28). Turbopack과 webpack, `package.json`의 `sideEffects: false` 유무로 네 번 빌드했다. 아래는 `sideEffects`가 없는 보통 앱의 결과다.

| 실제 빌드 | 지금 점검기 | 개수 |
|---|---|---|
| 브라우저 JS에 들어감 | 확인됨 | 7 |
| 브라우저 JS에 들어감 | **확인 필요** | 17 |
| 브라우저 JS에 들어감 | **알림 없음** | 1 |
| 들어가지 않음 | 확인 필요 | 15 |
| 들어가지 않음 | **확인됨** | 7 |
| 화면 HTML에 들어감(속성) | 확인 필요 2, 알림 없음 1 | 3 |

### `next.config`의 `env`

| 모양 | 이름 | 빌드 | 지금 | 바뀔 결과 |
|---|---|---|---|---|
| 브라우저 코드가 `process.env.X`를 씀 | e1direct | 들어감 | 확인 필요 | 확인됨 |
| `process.env['X']`, `process.env?.X`, 템플릿 안 | e2bracket, e13opt, e18tpl | 들어감 | 확인 필요 | 확인됨 |
| `const env = process.env` 뒤 `env.X` | e4alias | 들어감 | 확인 필요 | 확인됨 |
| 브라우저 코드가 쓰는 도우미 파일의 함수 | e5lib | 들어감 | 확인 필요 | 확인됨 |
| 쓰지 않는 내보내기지만 불러올 때 실행되는 호출 | e7unusedcall | 들어감 | 확인 필요 | 확인됨 |
| `pages/`의 화면 | e15page | 들어감 | 확인 필요 | 확인됨 |
| 설정 파일의 상수를 거친 값 | e11const | 들어감 | 확인 필요 | 확인됨 |
| `X: process.env.Y`이고 `Y`의 키가 `.env.local`에 있음 | e10fromenv | 들어감 | **알림 없음** | 확인됨 |
| 변수에 담은 이름으로 `process.env[n]` | e19dyn | Turbopack만 들어감 | 확인 필요 | 그대로 |
| `const { X } = process.env` | e3destr | 빠짐 | 확인 필요 | 그대로 |
| 쓰지 않는 함수, 서버 코드, 서버 액션, `getServerSideProps`, 주석, 아무도 안 씀 | e6, e8, e16, e14, e17, e9 | 빠짐 | 확인 필요 | 그대로 |
| `typeof window`나 `NODE_ENV`로 갈라지는 코드 | e12window, e21dev | 빠짐 | 확인 필요 | 그대로 |
| `env`의 `NEXT_PUBLIC_X`를 아무도 안 씀 | e20pub | 빠짐 | 확인됨 | 그대로 (`SPEC.md` 6.2: `NEXT_PUBLIC_`에 든 비밀 키는 `confirmed`) |

### 함께 내보내기 (`index`가 브라우저용과 관리자용을 모두 내보내고, 브라우저는 하나만 씀)

| 관리자 파일의 모양 | 이름 | 빌드 | 지금 | 바뀔 결과 |
|---|---|---|---|---|
| `export const admin = createClient(url, 키)` | b1call, b2fallback, b7star, b17deep, b19default | 들어감 | 확인 필요 | 확인됨 |
| `new Client(url, 키)`, 객체 안의 `new Headers(...)` | b9new, b16headers | 들어감 | 확인 필요 | 확인됨 |
| `import` 뒤 `export`, `import './admin'`, `import * as`, `import()` | b8, b18, b11, b12, b14 | 들어감 | 확인됨 | 그대로 |
| 문자열이나 객체, 함수 안에만 있음, `/* @__PURE__ */` 호출 | b3, b4, b5, b6, b15, b10 | 빠짐 | 확인 필요 | 그대로 |
| `import * as`로 불러왔지만 문자열을 안 씀 | b13nslit | 빠짐 | 확인됨 | 확인 필요 |

`package.json`에 `"sideEffects": false`가 있으면 b12, b14를 뺀 함께 내보내기가 모두 빠진다.

### 한 파일에 같이 있을 때

| 모양 | 이름 | 빌드 | 지금 | 바뀔 결과 |
|---|---|---|---|---|
| 불러온 파일의 쓰지 않는 호출 | s1call, s6viaconst | 들어감 | 확인됨 | 그대로 |
| 불러온 파일의 쓰지 않는 문자열, 객체, 함수 | s2, s3, s4, s5 | 빠짐 | **확인됨** | 확인 필요 |
| `"use client"` 파일 자신의 쓰지 않는 상수 | s7 | 빠짐 | 확인됨 | 그대로 |

s7을 그대로 두는 이유: `SPEC.md`는 브라우저 코드에 있는 비밀 키를 `confirmed`로 정하고, 기존 테스트도 그렇게 확인한다. 한 줄만 고치면 노출되는 자리이기도 하다.

**아직 모르는 것:** 외부 패키지는 `sideEffects: false`인 가짜 패키지로 대신했다. 진짜 `@supabase/supabase-js`로는 빌드하지 않았다.

## 사용자 확인이 필요한 것

`tests/unit/secrets.test.ts`의 "쓰지 않는 다시 내보내기 → 확인 필요"는 b1call과 같은 모양이다. 실제로는 키가 브라우저까지 가므로 **기대 결과를 `확인됨`으로 고쳐야 한다.** 이 기대 결과 하나만 바꾼다. 관리자 파일에 함수만 있는 경우는 `확인 필요`로 남는다는 테스트를 새로 더한다. 다른 기존 테스트를 바꿔야 하면 멈추고 묻는다.

## 판정 기준

- 키의 값을 읽었고, 브라우저에 남는 구문에서 이어지면 `확인됨`이다.
- `X: process.env.Y`에서 `Y`의 값이 ZIP에 없고 `X`나 `Y`의 이름에 `SERVICE_ROLE`이나 `SECRET`이 있으면, 브라우저에서 쓸 때 `secrets/public-name`처럼 `확인 필요`(높음)다. 이름만으로 `확인됨`을 만들지 않는다.
- 빌드 도구에 따라 다르거나 남는지 알 수 없으면 `확인 필요`다.
- 위치는 키가 적힌 줄이다. 키가 `.env`에 있으면 `next.config`의 그 줄이다. 설명에는 브라우저까지 이어지는 파일 경로와 변수 이름을 적는다.

## Global Constraints

- 업로드한 코드를 실행하지 않는다. `next.config`도 읽기만 한다.
- 비밀 키의 값은 Worker 밖으로 나가지 않는다. `.env`에서 읽은 값도 마찬가지다.
- 서버용 `.env` 키 자체는 지금처럼 보고하지 않는다.
- `fixtures/holdout`부터 `holdout-6`까지 바꾸지 않는다. 모두 이미 본 문제이므로 고친 뒤 점수를 처음 보는 예제의 결과로 적지 않는다.
- 화면은 문구만 바꾼다. 구조와 CSS는 건드리지 않는다.
- `main` 푸시는 바로 배포되므로 사용자 확인을 받은 뒤에만 한다. 커밋에 Claude 표시를 넣지 않는다.

## Review Focus

- 모노레포에 앱이 둘 → 한 앱의 `env`를 다른 앱의 브라우저 코드와 잇지 않는다. 경로의 시작 파일이 그 `next.config`와 같은 앱에 있을 때만 잇는다.
- 설정이 함수이거나 `withX(nextConfig)`로 감싸짐, `satisfies`가 붙음 → 안쪽 설정의 `env`를 읽는다. `webpack`이나 `experimental` 안의 다른 `env`는 읽지 않는다.
- `sideEffects`가 배열이거나 가장 가까운 `package.json`에 있음 → `false`가 아니어도 값이 있으면 지금처럼 `확인 필요`로 둔다.
- 관리자 파일이 `server-only`를 불러옴 → 빌드가 실패하는 구성이므로 지금처럼 따라가지 않는다.
- 서로 다시 내보내는 파일, 큰 파일 → 멈추지 않고, 점검이 눈에 띄게 느려지지 않는다.

---

### Task 1: 브라우저에 남는 구문

**Files:** Create `src/core/rules/bundle.ts`, `tests/unit/bundle.test.ts`. Modify `src/core/rules/secrets.ts`, `tests/unit/secrets.test.ts`

**Interfaces:**
- `browserRoutes(modules, files): Map<string, BrowserFile>`를 `secrets.ts`에서 `bundle.ts`로 옮긴다. `interface BrowserFile { route: string[]; kept: Node[] }`이고 `kept`는 남는 최상위 구문이나 선언이다.
- `keptNodes(module: Module, names: Iterable<string>): Node[]`. `names`는 쓰는 내보내기 이름이고 `'*'`는 전부다.

실행되는 구문은 `/* @__PURE__ */`가 없는 호출과 `new`, 대입, 함수 밖의 제어문이다. 함수와 화살표 함수의 안쪽은 불러올 때 실행되지 않는다.

- [ ] 실패하는 테스트를 쓴다. 두 번째와 세 번째 표의 모든 줄이 "바뀔 결과"대로 나오고, `sideEffects`가 있으면 b1call이 `확인 필요`다. 경로에는 `index`를 거친 파일이 모두 나온다.
- [ ] 승인받은 기존 기대 결과 하나를 고치고 `npx vitest run tests/unit/bundle.test.ts tests/unit/secrets.test.ts` → FAIL 확인
- [ ] 구현한다. `import * as lib`는 `lib.이름`으로만 쓰면 그 이름만, 다르게 쓰면 전부 쓰는 것으로 본다. `import()`는 전부다.
- [ ] 통과 확인 후 커밋 `fix: follow what the build keeps`

### Task 2: `next.config`의 `env`

**Files:** Create `src/core/rules/config-env.ts`, `tests/unit/config-env.test.ts`. Modify `src/core/rules/secrets.ts`

**Interfaces:**
- `readConfigEnv(module: Module, files: SourceFile[]): ConfigEnv[]`
- `interface ConfigEnv { name: string; offset: number; source: 'literal' | 'env-file' | 'unknown'; text: string; from?: string }`. `text`는 읽은 값이고 판정에만 쓴다. `from`은 `process.env.Y`의 `Y`다.

- [ ] 실패하는 테스트를 쓴다. 첫 번째 표의 모든 줄, 값을 모르는 `SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY` → `확인 필요`, 공개용 키 → 알림 없음, Review Focus의 앞 두 가지. 결과 어디에도 키의 값이 없다.
- [ ] FAIL 확인
- [ ] 구현한다. `typeof window`나 `NODE_ENV`를 보는 조건 안에서만 쓰면 `확인됨`으로 올리지 않는다.
- [ ] 단위 테스트 전체 통과 확인 후 커밋 `feat: read more of the build settings`

### Task 3: 예제와 공개 프로젝트 비교

**Files:** Create `fixtures/vulnerable/build-leak/`, `fixtures/safe/build-leak-ok/`. Modify `DECISIONS.md`

- [ ] 정답을 먼저 쓴다. 취약: `env`에 적은 키와 함께 내보낸 관리자 파일(`secrets/exposed` 2건). 안전: 같은 구성에서 키가 서버 환경 변수에만 있음(비밀 키 결과 없음).
- [ ] 임시 폴더에서 50가지 모양을 다시 비교한다. 빌드에 들어가지 않는데 `확인됨`인 것은 e20pub과 s7뿐이어야 한다.
- [ ] 이미 본 평가 예제 60개를 다시 재서 나빠진 것이 없는지 본다.
- [ ] 공개 프로젝트 10개를 배포된 버전과 비교한다. 중단이 없고 20% 넘게 느려지지 않아야 한다. 새 알림은 코드를 모두 읽는다. **절반 이상이 잘못 알린 것이거나 `확인됨`이 하나라도 틀리면 멈추고 묻는다.** 저장소 이름과 찾은 문제는 기록하지 않고, 키는 시험하지 않는다.
- [ ] 커밋 `test: add development examples`

### Task 4: 새 평가용 예제로 다시 재기

**Files:** Create `fixtures/holdout-7/`. Modify `docs/ACCURACY.md`, `README.md`

- [ ] 저장소 밖의 빈 폴더에 `SPEC.md`만 두고, 별도 에이전트 하나가 취약 5개, 안전 5개를 만든다. 지시문은 여섯 번째 평가와 같다. 그 전에 규칙을 커밋한다.
- [ ] SQL이 실행되는지와 정답이 기획서에 맞는지만 확인하고 커밋 `test: freeze seventh holdout set`
- [ ] 한 번 돌려 처음 나온 수치를 그대로 적는다. 배포된 버전으로도 재서 이번 수정의 효과인지 함께 적는다. 결과를 보고 규칙을 고치지 않는다.
- [ ] 커밋 `docs: publish seventh accuracy run`

### Task 5: 마지막 확인

- [ ] 단위 테스트, 타입 검사, 빌드, 브라우저 테스트를 전부 돌린다.
- [ ] **멈추고 보고한다.** 확인을 받은 뒤 `main`에 합쳐 푸시하고, 배포된 사이트에서 다시 확인한다.

## 하지 않는 것

- 서버 화면이 브라우저 화면에 속성으로 넘기는 키(p1~p3). 실제로 화면 HTML에 들어가고, 키가 `.env`에만 있으면 지금은 알림도 없다. 값이 컴포넌트를 거쳐 가는 길을 따로 따라가야 하므로 다음 작업으로 남기고 한계에 적는다.
- `compiler.define`, Babel 플러그인처럼 다른 방법으로 값을 넣는 설정
- Supabase가 아닌 서비스의 키
