# 공개 여부가 다른 테이블에 있는 정책 점검 Implementation Plan

> 실행할 때 superpowers:executing-plans로 작업을 하나씩 진행한다. 단계는 체크박스로 표시한다.

**Goal:** "공개한 글의 댓글"처럼 부모 행의 상태로 열리는 정책을, 부모 행을 그 상태로 바꾼 뒤 실제로 공격해 찾는다. 시험하지 못하면 통과가 아니라 `확인 필요`로 알린다.

**Architecture:** 정책, 정책이 부르는 함수, 부모 테이블의 읽기 정책에서 부모 행의 어떤 컬럼이 어떤 값이어야 하는지 뽑는다. A의 행이 외래 키로 가리키는 부모 행만 관리자 권한으로 그 상태로 바꾸고, 같은 트랜잭션에서 비회원과 B가 공격한 뒤 되돌린다. 식을 읽는 것은 값을 고르는 데에만 쓰고, 판정은 공격 결과로만 한다.

**Tech Stack:** 기존과 같음. 새 의존성 없음

**Spec:** `SPEC.md` 2(원칙 1, 2), 5, 6.1, 8장

## 지금의 문제

두 번째, 세 번째, 네 번째 평가에서 모두 같은 빈틈이 나왔다. 테스트 데이터의 글은 `draft`라서, 글이 공개됐을 때만 열리는 댓글 정책은 막힌 것으로 보인다.

`posts`(부모)와 `comments`로 19가지 형태를 만들어 현재 점검기를 돌리고, 부모 행을 공개 상태로 바꾼 뒤 직접 공격해 봤다(2026-12-27). **열리는 14가지 중 13가지가 `통과`로 나왔다.** 안전한 5가지는 공격도 막혔다.

| 형태 | 이름 | 직접 공격 | 지금 | 바뀔 결과 |
|---|---|---|---|---|
| `exists (… p.status = 'published')` | exists_status | 뚫림 | 통과 | 확인 필요 |
| 같은 정책, 민감 정보 없음 | exists_nosecret | 뚫림 | 통과 | 확인 필요 |
| 불리언 `p.is_public` | exists_bool | 뚫림 | 통과 | 확인 필요 |
| `post_id in (select id from posts where …)` | in_sub | 뚫림 | 통과 | 확인 필요 |
| `p.published_at is not null` | published_at | 뚫림 | 통과 | 확인 필요 |
| 조건 없이 `exists`만 있고, 부모의 읽기 정책이 공개 글만 보여줌 | rls_only | 뚫림 | 통과 | 확인 필요 |
| `security definer` 함수가 부모를 확인 | definer | 뚫림 | 통과 | 확인 필요 |
| 공개한 글이거나 내 글 | or_owner | 뚫림 | 통과 | 확인 필요 |
| 자기 컬럼과 부모를 함께 봄(`approved and …`) | own_and_parent | 뚫림 | 통과 | 확인 필요 |
| 두 단계 위 부모(반응 → 댓글 → 글) | grandparent | 뚫림 | 확인 필요(이유가 틀림) | 확인 필요(맞는 이유) |
| 공개한 글의 남의 댓글을 고침 | update_open | 뚫림 | 통과 | 확인 필요(높음) |
| 공개한 글에 남의 이름으로 댓글을 씀 | insert_as | 뚫림 | 통과 | 확인 필요(높음) |
| 넣을 값을 알 수 없음(`p.score > p.level`) | unknown_value | 뚫림 | 통과 | 확인 필요(시험하지 못함) |
| 외래 키가 없음 | no_fk | 뚫림 | 통과 | 확인 필요(시험하지 못함) |
| 부모의 주인만 봄 | safe_owner_parent | 막힘 | 통과 | 통과 |
| 공개한 글이면서 내 댓글 | safe_both | 막힘 | 통과 | 통과 |
| 공개한 글에 내 이름으로만 씀 | safe_insert_self | 막힘 | 통과 | 통과 |
| 추가할 때 부모의 주인도 확인 | safe_paid | 막힘 | 통과 | 통과 |
| 공개한 글이고 구성원이어야 함 | safe_member | 막힘 | 통과 | 통과 |

`grandparent`에는 "회원은 자기 comments 행의 post_id 값을 스스로 바꿀 수 있습니다"라고 나온다. 권한 올리기 점검이 관련 없는 컬럼을 지목한 것이다.

## 판정 기준

지금 같은 테이블의 상태로 열리는 경우(`is_public or user_id = auth.uid()`)와 똑같이 한다. 특정 상태에서만 열린 접근은 의도한 공개일 수 있으므로 `재현됨`이 아니라 `확인 필요`다. 읽기는 낮음, 수정·삭제·추가는 높음이다.

남의 이름으로 추가하거나 남의 댓글을 고치는 것은 의도일 가능성이 낮지만, 이번에는 `재현됨`으로 올리지 않는다. 올리려면 같은 테이블의 상태로 열리는 경우까지 함께 바꿔야 하고 이미 배포한 결과가 달라진다.

## Global Constraints

- 공격은 비회원과 B의 역할로, RLS와 GRANT와 트리거가 켜진 채 한다. 관리자 권한으로 바꾸는 것은 A의 행이 가리키는 부모 행의 상태뿐이다.
- 부모 행에서 기본 키, 외래 키, 주인 컬럼, 고유 컬럼은 바꾸지 않는다. 바꾸면 A의 데이터가 B의 것이 되어 거짓으로 열린다.
- B의 행, 구성원 명단, 권한 테이블의 B의 값은 바꾸지 않는다.
- 이미 열린 작업의 결과와 A 본인의 결과는 바뀌지 않는다. 모든 시도는 되돌린다.
- 부모는 두 단계까지만 따라간다. 부모 상태는 작업마다 최대 8개, 자기 상태와 합쳐 최대 24개다.
- `fixtures/holdout`부터 `holdout-4`까지 바꾸지 않는다. 모두 이미 본 문제이므로 고친 뒤 점수를 처음 보는 예제의 결과로 적지 않는다.
- 기존 테스트의 기대 결과를 바꿔야 하면 멈추고 묻는다.
- 화면은 문구만 바꾼다. 구조와 CSS는 건드리지 않는다.
- `main` 푸시는 바로 배포되므로 사용자 확인을 받은 뒤에만 한다. 커밋에 Claude 표시를 넣지 않는다.

## Review Focus

- 부모가 회원의 프로필(`profiles.is_admin`)이고 A의 행이 A의 프로필을 가리킴 → A를 관리자로 바꿔 시험해도 B가 막히면 `통과`다.
- 가리키는 외래 키가 비어 있거나 같은 부모를 두 컬럼으로 가리킴 → 오류 없이 끝난다.
- 부모 상태의 CHECK(`published`면 `published_at` 필수) → 불가능한 상태로 오류를 내지 않고, 필요한 값을 함께 넣거나 시험하지 못했다고 알린다.
- 부모 테이블에 테스트 데이터를 만들지 못함 → 지금처럼 `판정 불가`다.
- 공개 읽기로 지정한 테이블 → 읽기에는 새 알림을 띄우지 않는다.
- 정책이 많은 프로젝트 → 점검 시간이 20% 넘게 늘지 않는다.

---

### Task 1: 부모 행의 상태 뽑기

**Files:** Create `src/core/rls/parent.ts`, `tests/unit/parent.test.ts`. Modify `src/core/rls/privilege.ts`

**Interfaces:**
- `privilege.ts`에서 별칭과 함수 본문을 푸는 부분(`sourcesIn`, `valuesIn`)을 주인 없는 테이블에도 쓸 수 있게 내보낸다. 권한 올리기 점검의 결과는 바뀌지 않는다.
- Produces `parentStates(table: TableInfo, operation: Operation, catalog: Catalog): ParentStates`
- `interface ParentStates { states: ParentState[]; untested: string[] }`
- `interface ParentState { path: { column: string; table: string }[]; values: Row; clause: string }`. `path`는 A의 행에서 부모까지의 외래 키, `values`는 부모 행에 넣을 값, `clause`는 보여줄 정책 식이다. `untested`는 부모를 보지만 값이나 외래 키를 몰라 시험하지 못하는 정책 식이다.

- [ ] 실패하는 테스트를 쓴다. 정책 식은 PostgreSQL이 돌려주는 모양을 쓴다.
  - `exists_status`, `in_sub`, `definer`, `or_owner` → `values: { status: 'published' }`
  - `exists_bool` → `{ is_public: 'true' }`, `published_at` → 날짜 값
  - `rls_only` → 부모의 읽기 정책에서 값을 얻는다.
  - `grandparent` → `path`가 두 개다.
  - `unknown_value`, `no_fk` → `states: []`이고 `untested`에 식이 있다.
  - `safe_owner_parent` → 둘 다 비어 있다.
  - 상태가 9개 이상 → 8개만 시험하고 `untested`에 남긴다.
- [ ] `npx vitest run tests/unit/parent.test.ts` → FAIL 확인
- [ ] 구현한다. 비교하는 값은 `privilege.ts`의 방법으로 얻고, 시간과 `null` 비교는 `policy.ts`의 `stateFor`가 넣는 값과 같게 한다.
- [ ] 통과 확인. `privilege.test.ts`와 `self-promotion.test.ts`도 그대로 통과해야 한다. 커밋 `feat: read related row states`

### Task 2: 부모 상태를 바꿔 공격하고 판정하기

**Files:** Modify `src/core/rls/{types,attack,judge,promotion}.ts`. Create `tests/unit/parent-visibility.test.ts`

**Interfaces:**
- `AttackResult`에 `parent?: { table: string; values: Record<string, string> }`를 더한다. `condition`과 함께 채운다.
- `attack.ts`의 `conditional`이 `parentStates`를 함께 쓴다. `attackTable`의 앞 세 인자는 테스트가 순서대로 쓰므로 그대로 둔다.

- [ ] 실패하는 테스트를 쓴다.
  - 표의 19가지가 "바뀔 결과"와 심각도대로 나온다.
  - Review Focus의 앞 다섯 가지.
  - 문구: `이 조건을 만족하는 행에 접근했습니다: posts의 status가 published일 때`. 시험하지 못한 것은 `이 조건을 만족하는 행으로는 시험하지 못했습니다`와 정책 식.
  - `grandparent`의 설명에 `comments 행의 post_id`가 나오지 않는다.
  - A의 결과에는 `parent`가 없다.
- [ ] FAIL 확인
- [ ] 구현한다.
  - **순서:** 지금의 `conditional`에서 자기 상태만으로 열리지 않았을 때 부모 상태를 시험한다. 자기 컬럼도 보는 식이면 두 상태를 함께 바꾼다. 처음 성공한 것 하나만 더한다.
  - **수정·삭제:** 읽을 수 있는 행에만 되므로 읽기 정책의 부모 상태도 함께 시험한다.
  - **시험하지 못한 것:** 공격이 막혔고 `untested`가 있으며, 그 식이 A의 주인 컬럼과 B의 신원(`auth.uid()` 등)을 확인하지 않을 때만 `확인 필요`(낮음)로 알린다.
  - **틀린 이유 고치기:** 권한 올리기 점검은 정책이 B 자신의 행을 찾을 때만(부모의 주인을 `auth.uid()`와 비교하거나 그런 함수를 부를 때) 그 테이블을 권한 테이블로 본다.
- [ ] 단위 테스트 전체 통과 확인 후 커밋 `fix: attack with related row states`

### Task 3: 재검증, 예제, 공개 프로젝트 비교

**Files:** Create `fixtures/safe/public-thread/`, `fixtures/vulnerable/thread-edit/`. Modify `src/core/rls/scan.ts`, `DECISIONS.md`

- [ ] 재검증 테스트를 쓴다. 다른 원인으로 뚫린 `comments`를 고칠 때, 전에는 부모가 공개일 때만 되던 접근이 늘 되면 새로 열린 것으로 센다. FAIL을 확인하고 고친다.
- [ ] 정답을 먼저 쓴다. 안전: 공개한 글의 댓글을 읽고 자기 이름으로만 쓰는 블로그(`comments`와 `posts` 읽기가 `needs_review`). 취약: 같은 앱에 댓글 수정이 누구에게나 열리고(`rls/write` `reproduced`) 추가는 공개한 글에 남의 이름으로도 됨(`rls/insert` `needs_review`).
- [ ] 공개 프로젝트 10개를 배포된 버전과 비교한다. 두 버전을 **같은 드라이브에** 두고 번갈아 잰다. 중단이 없고 20% 넘게 느려지지 않아야 한다.
- [ ] 새로 나온 알림은 SQL을 모두 읽는다. **절반 이상이 잘못 알린 것이면 고치지 말고 바로 멈추고 묻는다.** 의도한 공개를 `확인 필요`로 알린 것은 잘못이 아니다. 저장소 이름과 찾은 문제는 기록하지 않는다.
- [ ] 이미 본 평가 예제 40개를 다시 재서 나빠진 것이 없는지 본다.
- [ ] 커밋 `test: cover related row states`

### Task 4: 새 평가용 예제로 다시 재기

**Files:** Create `fixtures/holdout-5/`. Modify `docs/ACCURACY.md`, `README.md`

- [ ] 규칙을 커밋한다. 브랜치 이름과 커밋 제목은 무엇을 고쳤는지 드러나지 않게 한다.
- [ ] 저장소 밖의 빈 폴더에 `SPEC.md`만 두고, 별도 에이전트 하나가 취약 5개, 안전 5개를 만든다. 지시문은 네 번째 평가와 같다.
- [ ] SQL이 실행되는지와 정답이 기획서에 맞는지만 확인하고 커밋 `test: freeze fifth holdout set`
- [ ] 한 번 돌려 처음 나온 수치를 그대로 적는다. 배포된 버전으로도 재서 이번 수정의 효과인지 함께 적는다. 결과를 보고 규칙을 고치지 않는다.
- [ ] README의 한계 문구를 고치고 커밋 `docs: publish fifth accuracy run`

### Task 5: 마지막 확인

- [ ] 단위 테스트, 타입 검사, 빌드, 브라우저 테스트를 전부 돌린다. 브라우저 테스트는 한 번에 하나씩 돌린다.
- [ ] **멈추고 보고한다.** 확인을 받은 뒤 `main`에 합쳐 푸시하고, 배포된 사이트에서 기존 테스트와 새 예제를 다시 확인한다.

## 하지 않는 것

- 외래 키 없이 이름만 같은 컬럼으로 연결된 부모를 시험하기. `확인 필요`로 알리기만 한다.
- 구성원이나 팀원의 권한 시험하기
- 조건부로 열린 수정과 추가를 `재현됨`으로 올리기
- 비밀 키가 `props`나 `next.config`로 브라우저에 가는 경우
