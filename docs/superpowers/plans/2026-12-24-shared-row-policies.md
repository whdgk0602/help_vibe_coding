# "공개한 것이거나 내 것" 정책 점검 Implementation Plan

**Goal:** 본인 확인과 행의 상태를 `or`로 묶은 정책에서, 본인이 아니어도 열리는 쪽을 찾아 실제로 공격한다. 시험하지 못하면 통과가 아니라 `확인 필요`로 알린다.

**Architecture:** 정책 식을 `or`와 `and`로 나눠 "이 중 하나만 맞으면 통과"하는 갈래의 목록으로 바꾼다. 요청한 사람을 보지 않는 갈래마다 A의 행을 그 상태로 만들고 기존 공격을 다시 한다. 판정은 지금처럼 공격 결과로만 한다. 새 의존성은 없다.

**Tech Stack:** 기존과 같음

**Spec:** `SPEC.md` 2(원칙 1, 2), 5, 6.1, 8장

## 지금의 문제

`src/core/rls/policy.ts`의 `openPolicies`는 식에 `auth.`이나 `select`가 하나라도 있으면 정책 전체를 건너뛴다. 전화번호가 있고 기본값이 비공개인 테이블에 `for all using (…)`로 직접 돌린 결과다(2026-12-24).

| 정책 식 | 지금(읽기·쓰기·추가) | 바뀔 결과 |
|---|---|---|
| `is_public or user_id = auth.uid()` | 통과 | 확인 필요 |
| `user_id = (select auth.uid()) or status = 'published'` | 통과 | 확인 필요 |
| `(is_public or user_id = auth.uid()) and deleted_at is null` | 통과 | 확인 필요 |
| `(status = 'draft' and user_id = auth.uid()) or status = 'published'` | 통과 | 확인 필요 |
| `is_public or exists (… m.user_id = auth.uid())` | 통과 | 확인 필요 |
| `score > 100 or user_id = auth.uid()` | 통과 | 확인 필요(시험하지 못함) |
| `case when is_public then true else user_id = auth.uid() end` | 통과 | 확인 필요(시험하지 못함) |
| `user_id is null or user_id = auth.uid()` | 통과 | 통과. 주인 없는 행은 남의 데이터가 아니다 |
| `is_public and user_id = auth.uid()` | 통과 | 통과 |
| `is_public` | 확인 필요 | 그대로 |

## Global Constraints

- 상태는 지금의 `is_public` 정책과 같게 준다. 읽기는 `확인 필요`(낮음), 쓰기와 추가는 `확인 필요`(높음)다. 공개한 글을 남이 읽는 것은 정상일 수 있으므로 `재현됨`으로 올리지 않는다. 따라서 이 수정으로 재현율은 오르지 않는다.
- 판정은 공격 결과로만 한다. 식을 읽는 것은 어떤 상태를 시험할지 고르는 데에만 쓴다.
- 갈래를 나누지 못하거나 상태를 만들지 못하면 `통과`가 아니라 "시험하지 못했습니다"인 `확인 필요`다.
- 수정 SQL이 바꿀 정책을 고르는 `openPolicies`는 바꾸지 않는다. 정상 정책을 지우는 수정안이 나오면 안 된다.
- `fixtures/holdout`과 정답은 바꾸지 않는다. 이미 본 문제이므로 고친 뒤의 점수를 "처음 보는 예제"의 결과로 적지 않는다.
- 화면의 구조와 CSS는 건드리지 않는다. 리디자인과 겹치지 않게 한다.
- `main`에 푸시하면 바로 배포되므로 사용자 확인을 받은 뒤에만 합치고 푸시한다. 커밋에 Claude 표시를 넣지 않는다.

## Review Focus

- 글자 안에 `or`, 괄호, 따옴표가 있음(`title = 'a or (b'`) → 글자는 나누지 않는다.
- 제한 정책(`as restrictive`)이 남의 접근을 막음 → 공격이 실패하므로 `통과`다.
- 공개 상태로 바꾸면 CHECK 제약에 걸림(`발행이면 published_at 필요`) → 통과가 아니라 "시험하지 못했습니다"다.
- 관리자 명단으로 열리는 갈래 → 지금처럼 `rls/roster`로만 알린다.
- `or`가 매우 많은 식 → 멈추지 않고 "시험하지 못했습니다"로 끝난다.

---

### Task 1: 정책 식을 갈래로 나누기

**Files:** Modify `src/core/rls/policy.ts`, Create `tests/unit/policy.test.ts`

**Interfaces:** Produces `openBranches(table: TableInfo, policy: Policy, operation: Operation): { clause: string; testable: boolean }[]`

- [ ] 실패하는 테스트를 쓴다. 입력은 PostgreSQL이 돌려주는 모양(`(is_public OR (user_id = auth.uid()))`)을 쓴다.
  - 위 표의 식마다 기대하는 갈래. 예: 세 번째 식 → `is_public and deleted_at is null` 하나.
  - 로그인 여부만 보는 조건은 참으로 본다: `auth.uid() is not null and is_public` → `is_public`.
  - 늘 참인 갈래는 넣지 않는다. 이런 정책은 첫 공격에서 이미 드러난다.
  - 소유자 컬럼이 비어 있어야 하는 갈래(`user_id is null`)는 넣지 않는다.
  - `auth.`, 하위 쿼리, 모르는 함수가 있는 갈래는 넣지 않는다.
  - `case`나 `not (…)` 안에 본인 확인과 다른 조건이 섞여 있거나 갈래가 16개를 넘으면 `testable: false` 하나로 돌려준다.
  - 글자 안의 `or`와 괄호, 큰따옴표 컬럼 이름, `between 1 and 5`를 잘못 나누지 않는다.
- [ ] 실행해 실패를 확인하고, 괄호와 따옴표를 세는 작은 분석기로 구현한 뒤 통과를 확인한다.
- [ ] 커밋 `feat: split policy clauses into branches`

### Task 2: 갈래마다 공격하고 판정하기

**Files:** Modify `src/core/rls/attack.ts`(`conditional`), `src/core/rls/judge.ts`(`untested`), Create `tests/unit/shared-rows.test.ts`

**Interfaces:** Consumes Task 1의 `openBranches`. `AttackResult.condition`에는 정책 전체가 아니라 성공한 갈래의 식을 넣는다. 화면과 Markdown은 이 값을 그대로 보여주므로 바꾸지 않는다.

- [ ] 실패하는 테스트를 쓴다.
  - 위 표의 열 가지 식을 `scan()`으로 돌려 세 규칙의 상태가 "바뀔 결과"와 같다.
  - `is_public or 본인` 읽기의 설명에 `is_public`이 나오고 `auth.uid()`는 나오지 않는다.
  - Review Focus의 제한 정책, CHECK 제약, 관리자 명단.
  - "누구나 봐도 되는 데이터예요"로 지정하면 읽기는 `통과`, 쓰기는 그대로 `확인 필요`다.
  - 쓰기만 `using (true)`로 재현되고 읽기는 `is_public or 본인`인 테이블에서, 제안한 수정 SQL이 읽기 정책을 지우지 않고 `verifyFix`가 `fixed: true`다.
- [ ] `conditional`이 `policiesFor`의 정책마다 갈래를 시험하고 처음 성공한 것을 돌려주게 한다. `untested`도 같은 갈래를 쓴다. 지금의 `is_public` 단독 정책도 같은 길로 처리해 결과가 그대로인지 확인한다.
- [ ] 전체 단위 테스트를 돌린다. 개발용 예제의 정답은 바꾸지 않는다. 달라진 것이 있으면 `SPEC.md` 5장으로 어느 쪽이 맞는지 따지고 `DECISIONS.md`에 적는다.
- [ ] 커밋 `fix: attack rows that policies share with others`

### Task 3: 개발용 예제와 공개 프로젝트로 확인

**Files:** Create `fixtures/vulnerable/shared-update/`, `fixtures/safe/public-or-mine/`, Modify `DECISIONS.md`

- [ ] 취약 예제: 공개 메모를 누구나 고칠 수 있는 앱(`확인 필요`, 높음). 안전 예제: 공개한 글은 누구나 읽고 쓰기는 본인만 되는 블로그(읽기만 `확인 필요`). 정답을 먼저 쓴다.
- [ ] 임시 폴더에 남아 있는 공개 프로젝트 ZIP 10개를 고치기 전과 후로 돌려 멈춤, 걸린 시간, `확인 필요` 개수를 비교한다. 프로젝트마다 60초를 넘으면 안 된다. 새로 생긴 항목은 정책을 모두 읽어 맞는지 확인한다. 이름과 찾은 문제는 기록하지 않는다. ZIP이 없어졌으면 다시 받지 않고 그렇게 보고한다.
- [ ] 커밋 `test: cover shared row policies`

### Task 4: 새 평가용 예제로 다시 재기

**Files:** Create `fixtures/holdout-2/`, Modify `docs/ACCURACY.md`, `README.md`, `DECISIONS.md`

- [ ] 별도 에이전트 하나가 취약 5개, 안전 5개를 새로 만든다. M4와 같은 조건으로 `SPEC.md`만 보게 하고, 이번에 무엇을 고쳤는지 알리지 않는다.
- [ ] SQL이 실행되는지와 정답이 기획서에 맞는지만 확인하고 커밋 `test: freeze second holdout set`
- [ ] 한 번 돌려 나온 수치를 그대로 적는다. 첫 번째 평가의 82%도 지우지 않는다. 첫 번째 예제를 다시 돌린 결과는 "이미 본 예제"라고 따로 적는다.
- [ ] README와 문서의 한계에서 고친 것을 지우고 남은 것을 적는다.
- [ ] 커밋 `docs: publish second accuracy run`

### Task 5: 마지막 확인

- [ ] 단위 테스트, 빌드, 브라우저 테스트를 전부 돌린다.
- [ ] **멈추고 보고한다.** 확인을 받은 뒤 `main`에 합쳐 푸시하고, 배포된 사이트에서 예제 체험과 보안 헤더를 다시 확인한다.

## 이번에 하지 않는 것

- 다른 테이블의 상태에 달린 공개(예: 발행된 글의 댓글). 여전히 `통과`로 나올 수 있어 한계에 적는다.
- `user_metadata`를 믿는 정책, `next.config.js`의 `env`를 거친 비밀 키, 컬럼을 묶은 외래 키의 테스트 데이터.
- 독립 검토 에이전트. 바뀌는 곳이 좁아 새 평가로 대신한다.
