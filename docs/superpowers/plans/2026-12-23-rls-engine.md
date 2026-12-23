# 뚫어봄 RLS 엔진 (M0–M1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 마이그레이션 SQL을 받아 격리된 PGlite에서 타인 접근을 재현하고, 수정 SQL이 공격은 막고 본인 접근은 유지하는지 검증하는 엔진을 만든다.

**Architecture:** `src/core/rls`는 React와 브라우저에 의존하지 않는 순수 TypeScript이며 `PGlite` 인스턴스를 인자로 받는다. Node(Vitest)와 브라우저 Worker가 같은 코드를 호출한다. 흐름은 `호환 환경 → 마이그레이션 → 카탈로그 조회 → 시드 → 공격 → 판정 → 수정 → 새 DB에서 재검증`이다.

**Tech Stack:** Next.js 16.5.3(`output: 'export'`), React 19.3.1, TypeScript 6.0.3, @electric-sql/pglite 0.6.4, Vitest 5.1.2, @playwright/test 1.66.1

**Spec:** `SPEC.md` (아래 "스펙 변경"이 SPEC.md와 다르면 이 문서가 우선한다)

## 사전 검증 결과 (2026-12-23, Windows / Node 24 / Edge)

| 실험 | 결과 |
|---|---|
| 역할 전환, RLS, `auth.uid()` (Node) | 동작. RLS 없음: B가 A의 1행 읽음 / 정책 적용 후: B 0행, A 1행 |
| 같은 방식의 RLS 테스트 (브라우저 Worker, Vite 빌드) | 동작. 부팅 약 2.3초 |
| Next.js 16.5.3 정적 빌드의 Worker에서 PGlite + uuid-ossp + pgcrypto | 부팅과 확장 생성 동작 (RLS는 미실행) |
| 내려받는 크기 | `pglite.wasm` 9.5MB(gzip 3.5MB) + `pglite.data` 6.3MB |
| `libpg-query` 18.3.0 (Next.js Worker) | **실패** (WASM 404) → 사용하지 않음 |
| 여러 문장을 한 번에 `exec` 후 중간 오류 | **앞 문장까지 모두 취소됨** → 문장 단위 실행 필요 |
| `UPDATE USING(true)` + 본인만 SELECT 정책 | `WHERE id=1`은 0행, `WHERE` 없으면 1행 변경 |
| 타인 명의 INSERT + `RETURNING` | SELECT 정책 때문에 42501, `RETURNING` 없으면 성공 |
| `security_invoker` 없는 뷰, `SECURITY DEFINER` 함수 | 테이블 RLS가 올바라도 전체 행 노출 |
| 참조 중인 행 DELETE | 정책이 열려 있어도 23503. `session_replication_role = replica`면 1행 삭제, 정책이 막으면 그대로 0행 |
| 자기 테이블을 참조하는 정책 | 42P17 무한 재귀 → 본인도 접근 불가 |
| `auth.users` 트리거 | 사용자 생성 시 프로필 행이 먼저 생김 |

## 스펙 변경

1. **기본 권한 가정을 명시한다.** Supabase는 2026-05-30부터 새 프로젝트, 2026-10-30부터 기존 프로젝트에서 새 `public` 테이블의 자동 GRANT를 없앤다고 공지했다(기존 테이블의 권한은 유지). `GrantMode = 'legacy' | 'explicit'`를 두고 기본은 `legacy`로 한다. 두 모드의 결과가 다르면 "이전 기본 권한으로 만들어진 테이블 기준"이라고 표시한다.
2. **UPDATE/DELETE는 두 번 시도한다.** `WHERE` 포함 시도가 성공하면 `reproduced`. `WHERE` 없는 시도만 성공하면 `needs_review`(Supabase API가 이런 요청을 허용하는지 `[확인 필요]`).
3. **INSERT 공격은 `RETURNING` 없이** 하고, 같은 트랜잭션에서 A의 기존 행을 관리자 권한으로 먼저 지운다. 지우지 않으면 `profiles`처럼 1인 1행인 테이블에서 취약해도 중복 키 오류(23505)가 나서 판정 불가가 된다.
4. **뷰와 `SECURITY DEFINER` 함수를 정적 경고로 추가한다.** `needs_review`까지만 준다. 넣지 않으면 데이터가 새는데도 "통과"로 표시될 수 있다.
5. **정책 실행 오류(42P17 등)는** 취약점이 아닌 기능 장애로 안내한다.
6. **소유자 추론은 간접 외래 키도 따라간다.** 예: `posts.author_id → profiles.id → auth.users.id`

## Global Constraints

- 판정은 규칙과 재현 결과로만 한다. AI는 취약 여부를 결정하지 않는다.
- 분석하지 못한 항목을 `passed`로 표시하지 않는다.
- 공격 쿼리는 반드시 `anon` 또는 `authenticated` 역할로 실행하고, 시도마다 롤백한다.
- `src/core`는 React, DOM, `node:*`를 import하지 않는다.
- 업로드 내용을 네트워크, 로그, 저장소로 보내지 않는다.
- 판정 로직은 테스트를 먼저 작성한다. 통과시키려고 `expected.json`이나 `holdout`을 바꾸지 않는다.
- 버전은 위 Tech Stack 값으로 고정한다(`npm i -E`). 사용자에게 보이는 문구는 한국어로 쓴다.
- **M0(Task 1–2)가 끝나면 결과를 보여주고 멈춘다.**

## Review Focus

- 확장, `storage`, `realtime`을 쓰는 실제 프로젝트의 마이그레이션 → 무관한 테이블은 계속 점검해야 한다 (Task 3)
- 한글 주석, `$$` 함수 본문, 문자열 안의 `;` → 문장이 잘못 잘리지 않아야 한다 (Task 3)
- `handle_new_user` 트리거가 프로필을 이미 만든 경우 → 시드가 중복 키로 실패하지 않아야 한다 (Task 5)
- 대문자나 예약어 테이블명(`"Order"`) → 모든 생성 SQL에서 식별자를 인용해야 한다 (Task 5)
- 의도적으로 공개한 게시글 → `reproduced`가 되지 않아야 한다 (Task 7)

## 파일 구조

```text
src/core/rls/
  types.ts        공용 타입
  sql.ts          식별자·문자열 인용
  compat.ts       Supabase 호환 환경
  session.ts      역할로 실행하고 롤백
  split.ts        SQL 문장 분리
  migrate.ts      마이그레이션 실행과 실패 기록
  catalog.ts      테이블, 정책, 소유자 컬럼, 뷰, 함수 조회
  seed.ts         사용자 A/B와 테스트 행
  attack.ts       공격과 정상 사용 시도
  judge.ts        결과 → Finding
  fix.ts          수정 SQL 생성
  scan.ts         전체 실행과 재검증
src/workers/db.worker.ts
fixtures/{vulnerable,safe}/<name>/{migrations/*.sql,expected.json}
tests/{unit,e2e}/
```

---

## M0. 기술 검증

### Task 1: 호환 환경과 RLS 재현 (Node)

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `DECISIONS.md`, `src/core/rls/{types,sql,compat,session}.ts`
- Test: `tests/unit/m0.test.ts`

**Interfaces — Produces:**
```ts
// types.ts: SPEC 7장의 Status, Severity, Finding, Evidence, AttackResult와 아래 타입
export type GrantMode = 'legacy' | 'explicit'
export type Actor = 'anon' | 'userA' | 'userB'
export type Operation = 'select' | 'insert' | 'update' | 'delete'
export const USER_A = '00000000-0000-4000-8000-00000000000a'
export const USER_B = '00000000-0000-4000-8000-00000000000b'
// sql.ts
export function ident(name: string): string    // "가" → "\"가\"", 내부 " 는 두 번
export function literal(value: string): string // 내부 ' 는 두 번
// compat.ts
export async function installCompat(db: PGlite, mode: GrantMode): Promise<void>
// session.ts
export type RunResult = { ok: true; rows: Record<string, unknown>[]; affected: number }
                      | { ok: false; code: string; message: string }
export async function runAs(db: PGlite, actor: Actor, sql: string, adminSetup?: string): Promise<RunResult>
```

- [ ] **Step 1: 준비.** `git init`, 의존성 설치, `npm test`를 `vitest run`으로 설정한다.
- [ ] **Step 2: 실패하는 테스트 작성**

```ts
// 공통 스키마: create table profiles(id uuid primary key references auth.users, phone text)
// 관리자로 USER_A, USER_B의 auth.users와 profiles를 1행씩 추가
const readA = `select * from profiles where id = '${USER_A}'`
test('RLS가 없으면 B와 비회원이 A의 행을 읽는다', async () => {
  expect(await runAs(db, 'userB', readA)).toMatchObject({ ok: true, rows: [{ id: USER_A }] })
  expect(await runAs(db, 'anon', readA)).toMatchObject({ ok: true, rows: [{ id: USER_A }] })
})
test('소유자 정책을 적용하면 B는 0행, A는 본인 1행', async () => {
  // enable RLS + for all to authenticated using (auth.uid()=id) with check (auth.uid()=id)
  expect(await runAs(db, 'userB', readA)).toMatchObject({ ok: true, rows: [] })
  expect(await runAs(db, 'userA', 'select * from profiles')).toMatchObject({ ok: true, rows: [{ id: USER_A }] })
})
test('explicit 모드에서 GRANT가 없으면 42501', async () => {
  expect(await runAs(explicitDb, 'userB', readA)).toMatchObject({ ok: false, code: '42501' })
})
test('실행 후 역할, JWT, 변경 내용이 남지 않는다', async () => {
  await runAs(db, 'userA', `update profiles set phone = 'x'`)
  const r = await db.query(`select current_user, auth.uid() uid, (select count(*)::int from profiles where phone='x') n`)
  expect(r.rows[0]).toEqual({ current_user: 'postgres', uid: null, n: 0 })
})
```

- [ ] **Step 3:** `npx vitest run tests/unit/m0.test.ts` → FAIL (모듈 없음)
- [ ] **Step 4: 구현**
  - `installCompat`: 역할 `anon`, `authenticated`, `service_role bypassrls`. 스키마 `auth`, `extensions`, `storage`. `auth.users(id uuid pk default gen_random_uuid(), email text, phone text, raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}', created_at timestamptz default now())`. `storage.buckets(id text pk, name text, public boolean)`, `storage.objects(id uuid pk, bucket_id text, name text, owner uuid)`, `storage.foldername(text) returns text[]`. 빈 publication `supabase_realtime`.
  - `auth.jwt()`는 `request.jwt.claims`를 읽고 비어 있으면 `{}`. `auth.uid()`와 `auth.role()`은 여기서 `sub`, `role`을 꺼낸다.
  - `auth`, `public`, `extensions` USAGE는 두 모드 모두 세 역할에 준다. `legacy`일 때만 `public`의 테이블과 시퀀스에 `ALTER DEFAULT PRIVILEGES ... GRANT ALL`을 적용한다.
  - `runAs` 순서: `BEGIN` → `adminSetup`(관리자) → `set_config('request.jwt.claims', …, true)` → `SET LOCAL ROLE` → 쿼리 → `finally ROLLBACK`. `adminSetup`이 실패하면 `code: 'SETUP'`을 반환한다.
- [ ] **Step 5:** 같은 명령 → 4개 PASS
- [ ] **Step 6:** `DECISIONS.md`에 사전 검증 표, 권한 변경 공지([changelog 45329](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)), `libpg-query` 제외 이유를 기록한다. Supabase API가 `WHERE` 없는 UPDATE를 막는지 공식 저장소에서 찾아보고, 못 찾으면 "미확인"으로 적는다.
- [ ] **Step 7:** `git commit -m "feat: reproduce RLS access in PGlite"`

### Task 2: 같은 시나리오를 브라우저 Worker에서 실행

**Files:**
- Create: `next.config.ts`, `src/app/{layout,page}.tsx`, `src/workers/db.worker.ts`, `src/core/rls/smoke.ts`, `playwright.config.ts`
- Modify: `tests/unit/m0.test.ts`
- Test: `tests/e2e/m0.spec.ts`

**Interfaces:**
- Consumes: `installCompat`, `runAs`
- Produces: `smoke(db: PGlite): Promise<{ openB: number; fixedB: number; fixedA: number }>` (RLS 전 B의 행 수, 정책 적용 후 B와 A의 행 수)

- [ ] **Step 1: 실패하는 테스트 작성.** 페이지는 결과 JSON을 `<pre data-testid="smoke">`로 보여주기만 한다.

```ts
test('브라우저 Worker에서 RLS가 재현된다', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByTestId('smoke')).toHaveText('{"openB":1,"fixedB":0,"fixedA":1}', { timeout: 30_000 })
})
```
  Vitest에도 `expect(await smoke(db)).toEqual({ openB: 1, fixedB: 0, fixedA: 1 })`를 추가한다.
- [ ] **Step 2:** `npx playwright test tests/e2e/m0.spec.ts` → FAIL
- [ ] **Step 3: 구현.** `output: 'export'`로 빌드하고 Playwright `webServer`가 `out/`을 정적 서버로 연다. Worker는 `new Worker(new URL('../workers/db.worker.ts', import.meta.url), { type: 'module' })`로 만든다.
- [ ] **Step 4:** `npm run build`, `npx playwright test`, `npm test` → 모두 PASS
- [ ] **Step 5:** `git commit -m "test: verify RLS reproduction in browser worker"`
- [ ] **Step 6: 멈춤.** M0 완료 조건 4개의 실행 결과를 사용자에게 보여주고 승인을 기다린다.

---

## M1. RLS 엔진

### Task 3: 문장 분리와 마이그레이션 실행

**Files:** Create `src/core/rls/{split,migrate}.ts` · Test `tests/unit/{split,migrate}.test.ts`

**Interfaces — Produces:**
```ts
export interface Statement { sql: string; line: number }  // line: 주석을 뺀 첫 토큰의 줄, 1부터
export function splitSql(source: string): Statement[]
export interface SqlFile { path: string; content: string }
export interface MigrationFailure { file: string; line: number; code: string; message: string
  scope: 'ignored' | 'all' | { tables: string[] } }       // tables: 'public.x' 형식
export async function createDb(mode: GrantMode): Promise<PGlite> // 확장 등록 + installCompat
export async function runMigrations(db: PGlite, files: SqlFile[]): Promise<MigrationFailure[]>
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test.each([
  [`select ';'; select 2`, 2],
  [`-- 한글; 주석\nselect 1; /* a; /* b; */ */ select 2;`, 2],
  [`create function f() returns int language sql as $fn$ select 1; $fn$; select 2`, 2],
  [`select E'it\\'s;'; select "a;b" from t`, 2],
  [`create function f() returns int language sql begin atomic select 1; select 2; end; select 3`, 2],
  [`  ;; -- 끝`, 0],
])('splitSql %#', (sql, n) => expect(splitSql(sql)).toHaveLength(n))
test('줄 번호', () => expect(splitSql('-- 가\n\nselect 1;\nselect 2').map(s => s.line)).toEqual([3, 4]))

test('파일명 순으로 실행하고 실패해도 앞뒤 문장은 유지한다', async () => {
  // 02_b.sql, 01_a.sql 순서로 전달. 01: create table a / 02: alter table a ... ; create table bad(x nosuch); create table c
  expect(failures).toMatchObject([{ file: '02_b.sql', scope: { tables: ['public.bad'] } }])
  expect(tables).toEqual(['a', 'c'])
})
test('미지원 확장은 테이블 판정에 영향을 주지 않는다', ...)  // create extension pg_cron → scope 'ignored'
test('지원 확장은 동작한다', ...)                      // "uuid-ossp", pgcrypto, with schema extensions → 실패 0개
test('대상을 알 수 없는 실패는 all', ...)               // do $$ begin raise exception 'x'; end $$ → scope 'all'
```

- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3: 구현**
  - `splitSql`은 한 글자씩 읽는 상태 기계다. 작은따옴표, `E''`, 큰따옴표, 달러 인용, 줄 주석, 중첩 블록 주석, `BEGIN ATOMIC … END`(내부 `CASE … END` 고려)를 구분한다.
  - `runMigrations`는 문장마다 `db.exec`한다. 단독 `BEGIN/COMMIT/ROLLBACK`은 건너뛴다. 그렇지 않으면 오류 하나로 이후 문장이 모두 실패한다.
  - 실패 범위: `create extension`, `comment on`, `alter publication`, `cron.`·`storage.`만 다루는 문장은 `ignored`. `create/alter table X`, `policy … on X`, `trigger … on X`, `index … on X`, `grant … on X`는 해당 테이블. 나머지는 `all`.
  - 확장은 `uuid_ossp`, `pgcrypto`, `citext`, `pg_trgm`, `unaccent`, `hstore`, `ltree`, `btree_gin`, `btree_gist`를 등록한다. `vector`는 M3에서 필요 여부를 본다.
- [ ] **Step 4:** 실행 → PASS · **Step 5:** `git commit -m "feat: run migrations statement by statement"`

### Task 4: 카탈로그와 소유자 추론

**Files:** Create `src/core/rls/catalog.ts` · Test `tests/unit/catalog.test.ts`

**Interfaces — Produces:**
```ts
export interface Column { name: string; type: string; notNull: boolean; hasDefault: boolean
  generated: boolean; enumValues?: string[]; fk?: { table: string; column: string } }
export interface Policy { name: string; command: Operation | 'all'; roles: string[]; permissive: boolean
  using: string | null; check: string | null }
export interface Owner { column: string; source: 'fk' | 'policy' | 'name' }
export interface TableInfo { name: string /* 'public.x' */; rlsEnabled: boolean; columns: Column[]
  primaryKey: string[]; uniques: string[][]; checks: string[]; policies: Policy[]; owner: Owner | null }
export interface Catalog { tables: TableInfo[]; unsafeViews: string[]; definerFunctions: string[] }
export async function readCatalog(db: PGlite): Promise<Catalog>
export function isSensitive(column: string): boolean
```

- [ ] **Step 1: 실패하는 테스트 작성**

| 테스트 | 기대값 |
|---|---|
| `id uuid references auth.users` | `{ column: 'id', source: 'fk' }` |
| `author_id references profiles(id)`, `profiles.id references auth.users` | `{ column: 'author_id', source: 'fk' }` |
| FK 없음, 정책 `using ((select auth.uid()) = writer)` | `{ column: 'writer', source: 'policy' }` |
| FK와 정책 없음, `user_id uuid` | `{ column: 'user_id', source: 'name' }` |
| `auth.users` FK가 두 개(`sender_id`, `receiver_id`)이고 정책으로도 하나로 좁혀지지 않음 | `null` |
| `security_invoker` 없는 뷰 / 있는 뷰 | `unsafeViews`에 앞의 것만 |
| `anon`이 실행 가능한 `SECURITY DEFINER` 함수 / 트리거 함수 | `definerFunctions`에 앞의 것만 |
| `isSensitive`: `email`, `phone_number`, `birthDate`, `access_token`, `address`, `연락처` | `true` |
| `isSensitive`: `title`, `body`, `created_at`, `token_count` | `false` |

- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3: 구현.** `pg_class`, `pg_policy`(`pg_get_expr`), `pg_constraint`, `pg_attribute`를 조회한다. 이름 후보 순서는 `user_id`, `owner_id`, `author_id`, `created_by`, `profile_id`, `userId`, `ownerId`다.
- [ ] **Step 4:** 실행 → PASS · **Step 5:** `git commit -m "feat: read catalog and infer owners"`

### Task 5: 시드

**Files:** Create `src/core/rls/seed.ts` · Test `tests/unit/seed.test.ts`

**Interfaces:**
- Consumes: `Catalog`, `TableInfo`, `ident`, `literal`
- Produces:
```ts
export type Row = Record<string, string | null>  // 값은 텍스트. SQL에서 컬럼 타입으로 캐스팅
export interface SeedTable { rowA: Row; rowB: Row; insertAsA: Row; insertAsB: Row } // insertAs*: 새 PK와 UNIQUE 값
export interface SeedResult { tables: Map<string, SeedTable>; failed: Map<string, string> } // 테이블 → 이유
export async function seed(db: PGlite, catalog: Catalog): Promise<SeedResult>
```

- [ ] **Step 1: 실패하는 테스트 작성.** 각 경우 `failed.size === 0`이고 관리자 조회로 A와 B의 행이 있어야 한다.
  - NOT NULL `text/int/numeric/bool/date/timestamptz/jsonb/uuid/text[]`와 enum 컬럼
  - `check (status in ('draft','done'))`, `check (price > 0)`, `check (char_length(name) >= 3)`
  - `email text unique`
  - `comments → posts → profiles → auth.users` 외래 키 순서
  - `handle_new_user` 트리거가 `profiles`를 먼저 만드는 경우
  - `create table "Order"("userId" uuid references auth.users, "group" text not null)`
  - 만족시킬 수 없는 `check (code ~ '^[A-Z]{3}-\d{9}$')` → `failed`에 이유가 있고 다른 테이블은 정상
  - 소유자 없는 테이블 → `rowA`, `rowB`가 서로 다른 PK로 들어감
- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3: 구현.** 외래 키 위상 정렬 후 사용자, 테이블 순으로 넣는다. 순환 외래 키는 nullable 쪽을 null로 둔다. CHECK는 `= ANY`/`IN` 목록의 첫 값, 숫자 후보 `1, 0, 10, 100`, 문자열 후보 `'test-a'`, 길이 20, 이메일, URL, 전화번호를 차례로 시도하며 테이블당 최대 20회다. 시도는 SAVEPOINT로 감싼다. A의 행이 이미 있으면 새로 넣지 않고 그 행을 읽어 쓴다. 테스트 값은 `a@example.test`, `010-0000-0001`처럼 가짜임이 분명한 값만 쓴다.
- [ ] **Step 4:** 실행 → PASS · **Step 5:** `git commit -m "feat: seed owned rows"`

### Task 6: 공격과 정상 사용 시도

**Files:** Create `src/core/rls/attack.ts` · Test `tests/unit/attack.test.ts`

**Interfaces:**
- Consumes: `runAs`, `SeedTable`, `TableInfo`
- Produces: `AttackResult`에 `blind?: boolean`, `code?: string`을 추가하고
```ts
export async function attackTable(db: PGlite, table: TableInfo, seed: SeedTable): Promise<AttackResult[]>
// 행위자 3 × 작업 4. UPDATE/DELETE에서 WHERE 시도가 blocked일 때만 blind 시도를 추가
```

- [ ] **Step 1: 실패하는 테스트 작성**

| 상황 | 기대값 |
|---|---|
| RLS 없는 `profiles` | anon과 userB의 4개 작업 모두 `allowed` |
| 소유자 정책 | anon과 userB 모두 `blocked`, userA 모두 `allowed` |
| 본인만 SELECT + `UPDATE USING(true)` | userB update: WHERE는 `blocked`, `blind: true`는 `allowed` |
| 1인 1행 `profiles` + `INSERT WITH CHECK(true)` | userB insert `allowed` (23505 아님) |
| 자기 참조 정책(42P17) | 모든 행위자의 select가 `error`, `code: '42P17'` |
| `posts`가 참조하는 `profiles` 행 삭제 + `DELETE USING(true)` | userB delete `allowed` (23503 아님) |
| 트리거가 `raise exception` | `error` (차단 아님) |
| 공격 후 전체 테이블 행 | 공격 전과 동일 |

- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3: 구현.** 42501과 0행은 `blocked`, 1행 이상은 `allowed`, 그 밖의 코드는 `error`다. UPDATE는 소유자가 아니고 PK가 아닌 첫 컬럼을 자기 자신으로 설정하고(`set c = c`), 그런 컬럼이 없으면 PK를 쓴다. 이 식은 컬럼을 읽으므로 blind 시도는 상수(`rowB` 값)로 설정한다. INSERT는 `RETURNING` 없이 하고 `adminSetup`에서 대상 소유자의 기존 행을 지운다. 이 삭제나 DELETE 공격이 23503이면 `adminSetup` 앞에 `set local session_replication_role = replica`를 넣어 한 번만 다시 시도한다. 외래 키만 끄고 RLS는 그대로 적용된다(실험으로 확인).
- [ ] **Step 4:** 실행 → PASS · **Step 5:** `git commit -m "feat: attack tables as other users"`

### Task 7: 판정

**Files:** Create `src/core/rls/judge.ts` · Test `tests/unit/judge.test.ts` (DB 없이 객체로 검사)

**Interfaces — Produces:**
```ts
export interface JudgeInput { catalog: Catalog; attacks: AttackResult[]; seedFailed: Map<string, string>
  failures: MigrationFailure[]; publicTables: Set<string> }
export function judge(input: JudgeInput): Finding[]  // id = `${ruleId}:${table}`
```

- [ ] **Step 1: 실패하는 테스트 작성** (위에서부터 먼저 맞는 규칙을 적용)

| 조건 | ruleId | 상태 / 심각도 |
|---|---|---|
| 실패 범위가 `all`이거나 해당 테이블, 또는 시드 실패 | 해당 `rls/*` | `inconclusive` |
| userA가 42P17 등 정책 오류 | `rls/policy-error` | `needs_review` / low |
| 소유자 있음, 타인이 민감 컬럼 읽음 | `rls/read` | `reproduced` / high |
| 위와 같지만 `publicTables`에 있음 | `rls/read` | `passed` |
| 타인이 읽음, 민감 컬럼 없음 | `rls/read` | `needs_review` / low |
| 타인이 UPDATE 또는 DELETE 성공(WHERE) | `rls/write` | `reproduced` / high |
| `blind`만 성공 | `rls/write` | `needs_review` / low |
| 타인 명의 INSERT 성공 | `rls/insert` | `reproduced` / medium |
| 소유자를 모르는데 접근 성공 | 해당 `rls/*` | 최대 `needs_review` |
| 공격이 `error` | 해당 `rls/*` | `inconclusive` |
| RLS 켜짐, 정책 없음 | `rls/no-policy` | `needs_review` / low |
| `unsafeViews`, `definerFunctions` 항목 | `rls/view`, `rls/definer` | `needs_review` / low |
| 모두 `blocked` | 해당 `rls/*` | `passed` |

  추가 테스트: `publicTables`에 있어도 `rls/write`는 `reproduced`다. 비회원이 회원 2명의 `phone`을 읽으면 제목은 `비회원이 profiles에서 회원 2명의 연락처를 읽었습니다.`다.
- [ ] **Step 2:** FAIL → **Step 3:** 구현. 읽힌 회원 수는 `affectedRows`를 쓰며, 이를 위해 SELECT 공격은 A의 행이 포함됐는지 확인하고 전체 조회 행 수를 기록한다. → **Step 4:** PASS → **Step 5:** `git commit -m "feat: judge attack results"`

### Task 8: 수정 SQL과 재검증

**Files:** Create `src/core/rls/{fix,scan}.ts` · Test `tests/unit/{fix,scan}.test.ts`

**Interfaces — Produces:**
```ts
export function buildFix(table: TableInfo, findings: Finding[]): { sql?: string; guidance: string }
export interface ScanOptions { grantMode?: GrantMode; publicTables?: Set<string>
  onProgress?: (step: 'db' | 'migrate' | 'seed' | 'attack') => void }
export interface ScanResult { findings: Finding[]; attacks: AttackResult[]; failures: MigrationFailure[]; grantMode: GrantMode }
export async function scan(files: SqlFile[], options?: ScanOptions): Promise<ScanResult>
export interface VerifyResult { fixed: boolean; attacksBlocked: boolean; ownerPreserved: boolean
  lostAccess: Operation[]; after: AttackResult[] }
export async function verifyFix(files: SqlFile[], table: string, fixSql: string, before: ScanResult): Promise<VerifyResult>
```

- [ ] **Step 1: 실패하는 테스트 작성**

```ts
test('넓은 정책을 교체해야 고쳐진다', ...)
// for all using(true): buildFix 결과에 `drop policy`가 있고 verifyFix → { fixed: true, lostAccess: [] }
test('정책만 추가하면 여전히 뚫린다', ...)
// 소유자 정책만 추가한 SQL → { fixed: false, attacksBlocked: false }
test('막기만 하고 정상 사용을 깨면 실패다', ...)
// `alter table profiles enable row level security` → { fixed: false, attacksBlocked: true, ownerPreserved: false,
//   lostAccess: ['select','insert','update','delete'] }
test('원래 안 되던 작업은 수정 후 실패로 보지 않는다', ...)  // 수정 전 A의 delete가 blocked → lostAccess에 없음
test('소유자가 null이거나 이름으로만 추론되면 SQL 없이 안내만 한다', ...)  // sql undefined
test('수정 SQL이 오류면 fixed: false', ...)
```

- [ ] **Step 2:** 실행 → FAIL
- [ ] **Step 3: 구현**
  - `buildFix`: `reproduced`인 작업만 대상으로 한다. RLS를 켜고, 해당 작업을 허용하는 permissive 정책 중 식에 소유자 비교가 없는 것을 `drop policy`한다. 지운 정책이 `all`이면 네 작업을 모두, 아니면 해당 작업만 `to authenticated`, `(select auth.uid()) = <소유자>`로 다시 만든다. 이름은 `<table>_<op>_own`이다.
  - RLS가 꺼져 있었다면 켜는 순간 정책 없는 작업이 모두 막히므로 네 작업의 정책을 모두 만든다.
  - 안내 문구에 "다른 회원에게 보여야 하는 테이블이라면 적용 전에 확인하세요."를 넣는다.
  - `verifyFix`는 새 PGlite에 원본, 수정 SQL, 시드를 차례로 적용한다. 대상 공격에는 `blind`도 포함한다. DB는 항상 `finally`에서 닫는다.
- [ ] **Step 4:** 실행 → PASS · **Step 5:** `git commit -m "feat: generate and verify fixes"`

### Task 9: 예제 10개로 전체 검증

**Files:** Create `fixtures/vulnerable/{no-rls-profiles,select-true,login-only,update-true,insert-other}/`, `fixtures/safe/{owner-policy,public-posts,trigger-profiles,chained-fk,extensions}/` · Test `tests/unit/fixtures.test.ts`

**Interfaces — Consumes:** `scan`, `verifyFix`. `expected.json` 형식:
```json
{ "findings": [{ "ruleId": "rls/read", "table": "public.profiles", "status": "reproduced" }], "fixable": ["public.profiles"] }
```

- [ ] **Step 1:** SQL과 `expected.json`을 **엔진을 실행하기 전에** 작성하고 커밋한다. 상태가 `passed`인 항목은 적지 않는다.
- [ ] **Step 2: 테스트 작성.** 폴더를 돌며 `passed`가 아닌 `{ruleId, table, status}` 목록이 `findings`와 순서 무관하게 정확히 같은지, `fixable`의 테이블마다 `verifyFix(...).fixed === true`인지 확인한다. `safe`에서는 `reproduced`가 0개여야 한다.
- [ ] **Step 3:** `npm test` 실행. 실패하면 엔진을 고친다. 기대값 자체가 틀렸다면 이유를 `DECISIONS.md`에 적고 사용자 확인을 받는다.
- [ ] **Step 4:** `npm test`와 `npx playwright test` 모두 PASS
- [ ] **Step 5:** `git commit -m "test: add RLS fixture corpus"` 후 M1 결과를 사용자에게 보고한다.

---

## 이후 단계 (M1 완료 후 각각 별도 계획 작성)

M1에서 확정된 인터페이스에 의존하므로 지금은 범위와 완료 조건만 정한다.

**M2. 체험 화면** (여기까지가 최소 포트폴리오)
- 예제 1개로 시작 → 진행 → 결과 → 상세 → 재검증. 첫 화면에서 재현 결과까지 클릭 1번으로 도달한다.
- 약 16MB의 DB 파일은 시작 화면에서 미리 받고 진행률을 표시한다.
- Worker 제한 시간 60초, 취소와 초과 시 `terminate()`.
- CSP `connect-src 'self'`로 외부 전송을 브라우저 차원에서 막는다. "코드는 브라우저 안에서만 분석됩니다"의 증거가 된다.
- 완료 조건: Playwright로 키보드만 써서 전체 흐름 통과.

**M3. ZIP과 코드 점검**
- 마이그레이션이 없는 프로젝트: `supabase db pull` 안내와 `.sql` 파일 직접 업로드를 제공하고, RLS는 `inconclusive`로 표시한다.
- 코드 분석은 `@babel/parser`를 우선 검토한다. TypeScript 7.0에는 안정된 프로그래밍 API가 없다.
- 인증 확인: `getClaims()`와 `getUser()`는 인정하고, 서버의 `getSession()` 단독 사용은 `needs_review`로 둔다. `middleware.ts`와 `proxy.ts`를 모두 인식한다.
- `NEXT_PUBLIC_` 변수는 비밀 키 값이 실제로 보일 때만 `confirmed`. `.env`가 ZIP에 없어 이름만 의심스러우면 `needs_review`.
- 완료 조건: 업로드한 ZIP의 고유 문자열이 어떤 네트워크 요청에도 없음.

**M4. 공개**
- `holdout` 10개 평가. 추가로 공개 저장소 10개 이상에서 **마이그레이션 실행 성공률과 판정 불가 비율**을 측정한다. 저장소 이름과 발견한 취약점은 공개하지 않는다.
- Markdown 내보내기, README, 시연 영상, 배포.
- README에 SchemaWall, Supabase RLS Tester와의 차이를 적는다.

**후보:** 본인 행의 `role`, `is_admin`을 직접 바꾸는 권한 상승 점검. 실험에서 재현됐고 공격 하나만 추가하면 되므로 M2 이후 첫 확장으로 추천한다.
