# `user_metadata`를 믿는 정책 점검 Implementation Plan

**Goal:** 회원이 스스로 바꿀 수 있는 `user_metadata`로 권한을 구분하는 정책을, B가 그 값을 바꾼 상태로 실제 공격해 찾는다. 시험하지 못하면 통과가 아니라 `확인 필요`로 알린다.

**Architecture:** 정책 식과 정책이 부르는 함수에서 `user_metadata`의 어떤 이름을 어떤 값과 비교하는지 뽑는다. 지금 공격이 막혔을 때만 B의 JWT와 `auth.users.raw_user_meta_data`에 그 값을 넣고 같은 공격을 다시 한다. 판정은 공격 결과로만 하고, 식을 읽는 것은 넣을 값을 고르는 데에만 쓴다. 새 의존성은 없다.

**Tech Stack:** 기존과 같음

**Spec:** `SPEC.md` 2(원칙 1, 2), 5, 6.1, 8장

## 지금의 문제

로그인한 회원은 `supabase.auth.updateUser({ data: { role: 'admin' } })` 한 줄로 자기 `user_metadata`를 바꿀 수 있다. Supabase의 점검 규칙도 정책에서 쓰지 말라고 하며 오류로 분류한다([splinter 0015](https://supabase.github.io/splinter/0015_rls_references_user_metadata/)). 공격자 B의 JWT에 이 값이 없어 지금은 모두 막힌 것으로 보인다. 전화번호가 있고 주인이 분명한 테이블에 본인 정책과 함께 `for all to authenticated using (…)`로 돌린 결과다(2026-12-24).

| 정책 식 | 지금(읽기·쓰기·추가) | 바뀔 결과 |
|---|---|---|
| `(auth.jwt() -> 'user_metadata' ->> 'role') = 'admin'` | 통과 | 재현됨 |
| `((select auth.jwt()) -> 'user_metadata' ->> 'role') = 'admin'` | 통과 | 재현됨 |
| `(auth.jwt() #>> '{user_metadata,role}') = 'admin'` | 통과 | 재현됨 |
| `(… ->> 'role') in ('admin', 'staff')` | 통과 | 재현됨 |
| `(… ->> 'is_admin')::boolean` | 통과 | 재현됨 |
| `org_id = (… ->> 'org_id')::uuid` | 통과 | 재현됨 |
| `is_admin()`이 안에서 `auth.jwt()`의 `user_metadata`를 봄 | 통과 | 재현됨 |
| `is_admin()`이 안에서 `auth.users.raw_user_meta_data`를 봄 | 통과 | 재현됨 |
| `(… ->> 'role') = 'editor' and status = 'review'` | 통과 | 확인 필요(높음). 특정 상태의 행만 열린다 |
| `auth.jwt() -> 'user_metadata' @> '{"role":"admin"}'` | 통과 | 확인 필요(시험하지 못함) |
| `(auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'` | 통과 | 통과. 서버만 바꿀 수 있다 |

## Global Constraints

- 상태는 `SPEC.md` 5장을 그대로 따른다. 남의 개인정보를 읽거나, 남의 행을 고치거나, 남의 이름으로 추가하면 `재현됨`이다. 주인을 알 수 없거나 민감 정보가 없는 읽기는 `확인 필요`까지다.
- 단, 이 방법으로만 열린 `확인 필요`는 "공개할 데이터라면 정상"이라고 안내하지 않는다. 정책이 제한하려던 데이터이므로 심각도는 높음이다.
- 값은 B에게만 넣는다. 비회원과 본인(A)의 결과, 이미 뚫린 작업의 결과는 바뀌지 않는다.
- `app_metadata`와 JWT 최상위의 값은 넣지 않는다. 회원이 바꿀 수 없다.
- `fixtures/holdout`과 `fixtures/holdout-2`는 바꾸지 않는다. 두 예제는 이미 본 문제이므로, 고친 뒤의 점수를 처음 보는 예제의 결과로 적지 않는다.
- 화면의 구조와 CSS는 건드리지 않는다. 문구만 바꾼다.
- `main`에 푸시하면 바로 배포되므로 사용자 확인을 받은 뒤에만 합치고 푸시한다. 커밋에 Claude 표시를 넣지 않는다.
- 브라우저 테스트를 돌리는 동안 PC가 절전에 들어가지 않는지 확인한다.

## Review Focus

- 가입 트리거(`handle_new_user`)가 `raw_user_meta_data`에서 이름을 복사함 → 정책이 부르지 않으므로 아무것도 알리지 않는다.
- `(… ->> 'role') = 'admin' and user_id = auth.uid()` → 값을 넣어도 막히므로 `통과`다.
- `user_metadata`와 `app_metadata`를 함께 확인함 → 막히므로 `통과`다.
- 공개 의도로 지정한 테이블 → 읽기는 지금처럼 `통과`, 쓰기는 그대로 알린다.
- 서로 부르는 함수, 값이 아주 많은 목록 → 멈추지 않고 "시험하지 못했습니다"로 끝난다.
- 수정안이 값 비교는 그대로 두고 더 넓게 열어 버림 → 재검증이 실패로 알린다.

---

### Task 1: 넣을 값 뽑기

**Files:** Modify `src/core/rls/catalog.ts`, Create `src/core/rls/metadata.ts`, `tests/unit/metadata.test.ts`

**Interfaces:**
- `Catalog`에 `metadataFunctions: { name: string; body: string }[]`를 더한다. 확장이 만든 것과 `auth` 등 호환용 스키마를 뺀 함수 중, 본문에서 직접 또는 다른 함수를 거쳐 `user_metadata`나 `raw_user_meta_data`를 보는 것이다. `body`에는 거쳐 간 함수의 본문도 잇는다.
- Produces `metadataClaims(table: TableInfo, operation: Operation, functions: Catalog['metadataFunctions']): { trusts: boolean; candidates: Claims[]; complete: boolean }`
- `type Claims = Record<string, { value: string | boolean } | { column: string }>`. `column`은 A의 행에 있는 그 컬럼의 값을 넣으라는 뜻이다.

- [ ] 실패하는 테스트를 쓴다. 입력은 PostgreSQL이 돌려주는 모양(`(((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = 'admin'::text)`)을 쓴다.
  - 위 표의 식마다 기대하는 후보. 예: 목록 → `role=admin`, `role=staff` 두 개. 불리언 → `is_admin=true`. `org_id` → `{ column: 'org_id' }`.
  - 한 식에 이름이 여러 개면 한 후보에 함께 넣는다. 후보는 작업마다 최대 16개이고, 넘으면 `complete: false`다.
  - `app_metadata`만 보는 식과 가입 트리거만 있는 DB → `trusts: false`.
  - `@>`, 하위 쿼리와 비교하는 식 → `trusts: true, candidates: [], complete: false`.
  - 서로 부르는 함수 두 개 → 끝난다.
- [ ] `npx vitest run tests/unit/metadata.test.ts` → FAIL 확인
- [ ] 구현한다. 함수는 이름으로 정책 식에서 찾고, 허용 정책(`policiesFor`)만 본다.
- [ ] 테스트 통과 확인 후 커밋 `feat: find user metadata that policies trust`

### Task 2: 값을 바꿔 공격하고 판정하기

**Files:** Modify `src/core/rls/{types,session,attack,judge,scan}.ts`, `src/core/report/labels.ts`, Create `tests/unit/user-metadata.test.ts`

**Interfaces:**
- `AttackResult`에 `metadata?: Record<string, string | boolean>`를 더한다. B가 자기 `user_metadata`를 이 값으로 바꿨을 때만 성공했다는 뜻이다.
- `runAs(db, actor, sql, adminSetup?, adminCheck?, metadata?)`. 있으면 JWT의 `user_metadata`에 넣는다. `auth.users`의 값은 `attack.ts`가 준비 SQL로 같은 트랜잭션에서 바꾸고 함께 되돌린다.

- [ ] 실패하는 테스트를 쓴다.
  - 위 표의 11가지 형태가 "바뀔 결과"대로 나온다(읽기, 쓰기, 추가 각각).
  - Review Focus의 앞 네 가지.
  - 주인이 없는 테이블의 쓰기 → `확인 필요`(높음). 민감 정보가 없는 읽기 → `확인 필요`(높음).
  - 제목과 설명에 바꾼 값이 나온다: `다른 회원이 자기 user_metadata의 role을 admin으로 바꾸고 …`.
- [ ] FAIL 확인
- [ ] 구현한다.
  - `attack.ts`: B의 결과가 모두 막혔거나 `blind`, `condition`뿐일 때 후보마다 다시 시도하고 처음 성공한 결과를 더한다. 모두 막히면 정책 식의 `stateFor` 상태로 A의 행을 바꿔 한 번 더 시도하고, 성공하면 `condition`도 함께 적는다.
  - `judge.ts`: `metadata`가 있는 성공을 뚫린 것으로 본다. `trusts`인데 성공이 없고 `complete`가 아니면 "`user_metadata`를 믿는 정책을 시험하지 못했습니다"인 `확인 필요`다. 이 정보는 `scan.ts`가 넘긴다.
  - `scan.ts`: 원인 SQL로 그 정책을 보여준다. `verifyFix`의 `newlyExposed`는 `metadata`가 필요했던 접근이 이제 없이도 되면 새로 열린 것으로 센다(명단과 같은 처리).
- [ ] 단위 테스트 전체 통과 확인 후 커밋 `fix: attack policies that trust user metadata`

### Task 3: 수정안과 재검증

**Files:** Modify `src/core/rls/fix.ts`, `tests/unit/fix.test.ts`

- [ ] 실패하는 테스트를 쓴다.
  - 정책 식이 `user_metadata`를 직접 보면 `alter policy`로 그 부분만 `app_metadata`로 바꾼 SQL을 준다. 재검증 결과는 `fixed: true`이고 본인 접근은 유지된다.
  - 안내 문구: 관리자 권한은 서버에서 `app_metadata`로 옮겨야 하며, 옮기기 전에는 관리자도 접근할 수 없다고 적는다.
  - 함수 안에서 보면 SQL 없이 함수 이름과 바꿀 방법만 안내한다.
  - 같은 테이블에 다른 원인 정책이 있으면 기존 수정 SQL 뒤에 잇고, 둘 다 막힌다.
- [ ] FAIL 확인 → 구현 → 통과 확인 후 커밋 `feat: suggest app metadata for role checks`

### Task 4: 개발용 예제와 공개 프로젝트 비교

**Files:** Create `fixtures/vulnerable/metadata-role/`, `fixtures/safe/app-metadata-role/`, Modify `DECISIONS.md`

- [ ] 정답을 먼저 쓴다. 취약: 회원 상담 기록을 `user_metadata.role = 'counselor'`이면 읽고 고침(읽기, 쓰기 `reproduced`, 수정 가능). 안전: 같은 앱이 `app_metadata`를 쓰고, 가입 트리거가 `raw_user_meta_data`에서 별명을 복사함(결과 없음).
- [ ] 예제 테스트 통과 확인
- [ ] 공개 프로젝트 10개를 전후로 비교한다. 중단이 없고 프로젝트마다 60초를 넘지 않아야 한다. 새로 나온 `재현됨`은 SQL을 읽어 모두 확인한다. 저장소 이름과 찾은 문제는 기록하지 않는다.
- [ ] 커밋 `test: cover user metadata policies`

### Task 5: 새 평가용 예제로 다시 재기

**Files:** Create `fixtures/holdout-3/`, Modify `docs/ACCURACY.md`, `README.md`

- [ ] 별도 에이전트 하나가 취약 5개, 안전 5개를 새로 만든다. 지난번과 같이 `SPEC.md`만 보게 하고, 무엇을 고쳤는지 알리지 않는다.
- [ ] 규칙을 커밋한 뒤에 예제를 연다. SQL이 실행되는지와 정답이 기획서에 맞는지만 확인하고 커밋 `test: freeze third holdout set`
- [ ] 한 번 돌려 나온 수치를 그대로 적는다. 앞의 82%, 78%도 남긴다. 이미 본 예제의 결과는 따로 적는다.
- [ ] README와 문서의 한계를 고치고 커밋 `docs: publish third accuracy run`

### Task 6: 마지막 확인

- [ ] 단위 테스트, 타입 검사, 빌드, 브라우저 테스트를 전부 돌린다.
- [ ] **멈추고 보고한다.** 확인을 받은 뒤 `main`에 합쳐 푸시하고, 배포된 사이트에서 다시 확인한다.

## 이번에 하지 않는 것

- 가입 트리거가 `raw_user_meta_data`의 역할을 `profiles.role`에 복사하는 경우. 가입할 때 값을 정할 수 있어 위험하지만, 공격 방법이 달라 한계에 적는다.
- 서버 코드에서 `user.user_metadata.role`을 믿는 것(코드 점검).
- `next.config`의 `env`를 거친 비밀 키. 두 평가에서 모두 놓쳤지만 다른 규칙이다.
- 다른 테이블의 상태에 달린 공개, 조건이 붙은 남의 이름 추가(`확인 필요`로 알림).
