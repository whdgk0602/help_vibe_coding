# 스스로 권한을 올리는 회원 점검 Implementation Plan

> 실행할 때 superpowers:executing-plans로 작업을 하나씩 진행한다. 단계는 체크박스로 표시한다.

**Goal:** 회원이 자기 행의 `role` 같은 값을 직접 바꿔 권한을 얻는 두 단계 공격을 실제로 해 보고 찾는다. 시험하지 못하면 통과가 아니라 `확인 필요`로 알린다.

**Architecture:** 정책과 정책이 부르는 함수가 어느 테이블의 어떤 컬럼 값으로 권한을 정하는지 뽑는다. B가 자기 행을 그 값으로 바꿀 수 있는지 B의 권한으로 먼저 해 보고, 된 것만 모은다. 막혔던 공격을 "B가 자기 행을 바꾼다 → 공격한다" 순서로 한 트랜잭션에서 다시 한다. 식을 읽는 것은 넣을 값을 고르는 데에만 쓰고, 판정은 공격 결과로만 한다.

**Tech Stack:** 기존과 같음. 새 의존성 없음

**Spec:** `SPEC.md` 2(원칙 1, 2), 5, 6.1, 8장

## 지금의 문제

세 번째 평가에서 놓친 4건이 모두 이 경우다. `using (id = auth.uid())`인 수정 정책은 "어느 행인지"만 막고 "어느 컬럼인지"는 막지 않는다. 그래서 회원이 자기 `role`을 `admin`으로 바꿀 수 있다.

`profiles`(권한)와 `passes`(회원권)로 13가지 형태를 만들어 현재 점검기를 돌리고, 두 단계 공격을 연습용 DB에서 직접 해 봤다(2026-12-24). **구멍이 있는 8가지도 모두 `통과`로 나왔다.**

| 형태 | 이름 | 직접 공격 | 지금 | 바뀔 결과 |
|---|---|---|---|---|
| 정책 안에서 `profiles`를 조회, `role = 'admin'` | subquery | 뚫림 | 통과 | 재현됨 |
| `security definer` 함수가 `role = 'admin'`을 확인 | definer | 뚫림 | 통과 | 재현됨 |
| 함수가 `role`을 돌려주고 정책이 비교 | returns_role | 뚫림 | 통과 | 재현됨 |
| 불리언 `is_admin` | bool | 뚫림 | 통과 | 재현됨 |
| `role = 'admin' and approved` 두 컬럼 | two | 뚫림 | 통과 | 재현됨 |
| 가입 뒤 앱이 자기 프로필을 추가함. `role`을 적어 넣을 수 있음 | insert_own | 뚫림 | 통과 | 재현됨 |
| 주인 없는 유료 글, `is_premium` | no_owner_data | 뚫림 | 통과 | 확인 필요(높음) |
| 자기 `team_id`를 남의 팀으로 바꿈 | tenant | 뚫림 | 통과 | 확인 필요(중간). 의도한 팀 이동인지 알 수 없다 |
| 수정 정책이 없음 | no_update | 막힘 | 통과 | 통과 |
| `role`에 수정 권한(GRANT)이 없음 | col_grant | 막힘 | 통과 | 통과 |
| 트리거가 `role`을 원래 값으로 되돌림 | trigger | 막힘 | 통과 | 통과 |
| `with check (… and role = 'member')` | with_check | 막힘 | 통과 | 통과 |
| 추가 정책은 있지만 가입 트리거가 이미 프로필을 만듦 | insert_auto | 막힘 | 통과 | 통과 |

`trigger`는 수정 요청이 성공으로 끝나고 값만 되돌아간다. 요청이 성공했는지가 아니라 **값이 실제로 바뀌었는지**를 봐야 한다.

## Global Constraints

- 상태는 `SPEC.md` 5장을 따른다. 남의 개인정보를 읽거나, 남의 행을 고치거나, 남의 이름으로 추가하면 `재현됨`이다. 주인이 없거나 민감 정보가 없으면 `확인 필요`까지다.
- 첫 단계도 반드시 B의 역할로, RLS와 GRANT와 트리거가 켜진 채 실행한다. 관리자 권한으로 대신 값을 바꾸지 않는다.
- B에게만 한다. 비회원과 A의 결과, 이미 뚫린 작업의 결과는 바뀌지 않는다.
- 모든 시도는 되돌린다. 다음 공격에 남지 않아야 한다.
- 이 방법으로만 열린 `확인 필요`는 "공개할 데이터라면 정상"이라고 안내하지 않는다.
- `fixtures/holdout`, `holdout-2`, `holdout-3`은 바꾸지 않는다. `holdout-3`도 이제 이미 본 문제이므로, 고친 뒤의 점수를 처음 보는 예제의 결과로 적지 않는다.
- 화면은 문구만 바꾼다. 구조와 CSS는 건드리지 않는다.
- `main` 푸시는 바로 배포되므로 사용자 확인을 받은 뒤에만 한다. 커밋에 Claude 표시를 넣지 않는다.

## Review Focus

- 회원이 바꿀 수 있지만 권한과 무관한 컬럼(`name`, 자기 글의 `is_public`) → 아무것도 알리지 않는다.
- 권한을 올려도 자기 행만 보이는 정책(`p.role = 'admin' and user_id = auth.uid()`) → `통과`다.
- `updated_at` 트리거처럼 다른 컬럼을 함께 바꾸는 트리거 → 공격이 그대로 된다.
- `role`이 enum이거나 `check (role in (…))`에만 값이 나오는 테이블 → 허용된 값으로 시험한다.
- 수정안이 `role`은 막았지만 회원이 이름도 못 바꾸게 됨 → 고쳐졌다고 하지 않는다.
- 권한 테이블이 많은 프로젝트 → 시도 횟수에 상한이 있어 점검 시간이 크게 늘지 않는다.

---

### Task 1: 권한을 정하는 컬럼과 값 뽑기

**Files:** Create `src/core/rls/privilege.ts`, `tests/unit/privilege.test.ts`. Modify `src/core/rls/catalog.ts`, `src/core/rls/metadata.ts`

**Interfaces:**
- `Catalog`에 `functions: { name: string; body: string }[]`를 더한다. 지금 `BODIES`로 읽는 함수 전체이고, `body`에는 그 함수가 부르는 함수의 본문도 잇는다. 호출 관계는 `metadataFunctions`가 쓰는 방법(이름 집합을 한 번만 구함)을 함께 쓴다. 정규식을 함수 쌍마다 돌리면 큰 프로젝트가 시간 초과로 멈춘다.
- Produces `privilegeSources(table: TableInfo, operation: Operation, catalog: Catalog): PrivilegeSource[]`
- `interface PrivilegeSource { table: string; candidates: Row[]; complete: boolean }`. `table`은 권한을 적어 둔 테이블, `candidates`는 B의 행에 넣어 볼 값이다. `complete: false`면 어떤 값을 넣어야 하는지 다 알지 못한다.

- [ ] 실패하는 테스트를 쓴다. 정책 식은 PostgreSQL이 돌려주는 모양을 쓴다.
  - `subquery`, `definer`, `returns_role` → `[{ role: 'admin' }]`, `complete: true`
  - `bool` → `[{ is_admin: 'true' }]`
  - `two` → 한 후보에 함께: `{ role: 'admin', approved: 'true' }`
  - `role in ('admin', 'staff')` → 후보 두 개
  - 비교하는 값이 식에 없고 enum이나 CHECK 목록이 있음 → 그 목록의 값
  - `tenant` → `candidates: []`, `complete: false`
  - 정책이 권한 테이블을 부르지 않음, 비교하는 컬럼이 기본 키와 주인 컬럼뿐임(`p.id = auth.uid()`) → `[]`
  - 후보는 테이블마다 최대 8개. 넘으면 `complete: false`
  - 서로 부르는 함수 두 개 → 끝난다
- [ ] `npx vitest run tests/unit/privilege.test.ts` → FAIL 확인
- [ ] 구현한다. 권한 테이블은 주인(`owner`)이 있고 식이나 함수 본문에 이름이 나오는 테이블이다. 비교하는 자리(`=`, `in`, `= any`, 불리언으로 씀, 함수가 바로 돌려줌)에 있는 컬럼만 본다. 수정과 삭제는 읽기 정책의 것도 합친다.
- [ ] 통과 확인. `metadata.test.ts`도 그대로 통과해야 한다. 커밋 `feat: find columns that grant access`

### Task 2: 두 단계로 공격하고 판정하기

**Files:** Modify `src/core/rls/{types,session,attack,judge,scan}.ts`. Create `tests/unit/self-promotion.test.ts`

**Interfaces:**
- `AttackResult`에 `promoted?: { table: string; values: Record<string, string>; by: 'update' | 'insert' }`를 더한다. B가 자기 행을 이렇게 바꾼 뒤에만 성공했다는 뜻이다.
- `runAs`에 `first?: { sql: string; check: string }`를 더한다. 역할을 바꾼 뒤 본 쿼리 전에 행위자 권한으로 `sql`을 실행한다. 이어서 관리자로 `check`를 실행해 `ok`가 참인지 보고, 다시 행위자로 돌아온다. 아니면 `{ ok: false, code: 'FIRST' }`다. 여섯째 인자 `metadata`를 `{ metadata?, first? }`로 바꿔 함께 받는다. 앞의 다섯 인자는 테스트가 순서대로 쓰므로 그대로 둔다.
- `attack.ts`의 `findPromotions(db, catalog, seeded): Promise<{ possible: Promotion[]; unclear: Set<string> }>`. 전체 점검에서 한 번만 실행한다. `unclear`는 B가 권한 컬럼을 바꿀 수는 있지만 넣을 값을 모르는 테이블이다.

- [ ] 실패하는 테스트를 쓴다.
  - 위 표의 13가지 형태가 "바뀔 결과"대로 나온다(읽기, 쓰기, 추가 각각).
  - Review Focus의 앞 네 가지.
  - 권한 테이블 자신: `profiles` 읽기 정책이 `id = auth.uid() or is_admin()`이면 `profiles` 읽기도 `재현됨`이다.
  - 제목: `다른 회원이 자기 profiles 행을 바꿔(role: admin) passes에서 회원 2명의 연락처를 읽었습니다.`
  - 원인 SQL로 `passes`가 아니라 `profiles`의 수정 정책(`insert_own`은 추가 정책)을 보여준다.
  - 비회원과 A의 결과에는 `promoted`가 없다.
- [ ] FAIL 확인
- [ ] 구현한다.
  - **바꿔 보기:** B의 행이 있으면 `update … set 값 where 주인 = B`로 한다. 안 되고 가입할 때 자동으로 생기는 테이블(`seeded.automatic`)이 아니면, B의 행을 지운 상태에서 `insert`로 한다. B의 행에 값이 실제로 들어갔을 때만 `possible`에 넣는다. 이미 같은 값이면 뺀다.
  - **공격:** B의 작업이 막혔을 때만, 그 작업의 정책이 보는 권한 테이블의 `possible`로 다시 한다. 처음 성공한 것 하나만 더한다. `metadata`를 시험하는 것과 같은 자리이며 그 뒤에 둔다. 두 방법을 섞어 쓰는 공격은 하지 않는다.
  - **판정:** `promoted`가 있는 성공은 뚫린 것으로 본다. 주인이 없거나 민감 정보가 없는 읽기는 `확인 필요`(높음)다. 성공이 없고 그 작업이 `unclear` 테이블을 보면 `확인 필요`(중간)이며, 회원이 바꿀 수 있는 값을 정책이 믿지만 다 시험하지 못했다고 적는다.
- [ ] 단위 테스트 전체 통과 확인 후 커밋 `fix: attack by self promotion first`

### Task 3: 수정안과 재검증

**Files:** Modify `src/core/rls/{fix,scan}.ts`, `tests/unit/fix.test.ts`

수정안은 문제가 나온 `passes`가 아니라 원인인 `profiles`를 고친다. Supabase 문서의 [컬럼 권한](https://supabase.com/docs/guides/database/postgres/column-level-security) 방법을 쓴다. 아래 SQL을 연습용 DB에 적용하면 첫 단계가 권한 오류로 막히는 것을 확인했다.

```sql
revoke update on "public"."profiles" from anon, authenticated;
grant update ("id", "name", "phone") on "public"."profiles" to authenticated;
```

- [ ] 실패하는 테스트를 쓴다.
  - `subquery`: 위 SQL이 나온다. 지금 수정할 수 있는 컬럼에서 권한 컬럼만 뺀다. 재검증 결과는 `fixed: true`다.
  - `insert_own`: `update` 대신 `insert`에 같은 방법을 쓴다. 권한 컬럼에 기본값이 없으면 회원가입이 막히므로 SQL 없이 안내만 한다.
  - 권한 테이블의 정상 사용도 확인한다: 수정 전에 되던 본인의 `profiles` 수정·추가가 안 되면 `fixed: false`이고 `lostAccess`에 나온다. 예: `revoke update`만 적은 SQL.
  - `passes`에 `using (true)`도 있으면 두 수정안을 이어 붙이고 둘 다 막힌다.
  - 엉뚱한 수정(`passes`의 본인 정책만 다시 만듦) → `fixed: false`
  - 안내 문구: 관리자가 화면에서 다른 회원의 권한을 바꾸고 있다면 그 기능도 막히니 서버로 옮겨야 한다. 나중에 컬럼을 더하면 수정 권한을 따로 줘야 한다.
- [ ] FAIL 확인 → 구현 → 통과 확인
  - `verifyFix`는 지금 문제가 나온 테이블만 다시 공격한다. `promoted`가 있으면 권한 테이블도 함께 공격해 A의 작업을 비교한다.
  - `newlyExposed`는 `metadata`와 같은 방법으로, 전에는 권한을 올려야 했던 접근이 그냥 되면 새로 열린 것으로 센다.
- [ ] 커밋 `feat: suggest column grants for role columns`

### Task 4: 개발용 예제와 공개 프로젝트 비교

**Files:** Create `fixtures/vulnerable/self-promotion/`, `fixtures/safe/locked-role/`. Modify `DECISIONS.md`

- [ ] 정답을 먼저 쓴다. 취약: 학원 앱에서 `is_teacher()`가 `members.role`을 보고, 회원이 자기 행을 고칠 수 있음(`members`와 `counsel_notes`의 읽기, `counsel_notes`의 쓰기가 `reproduced`). 안전: 같은 앱이 `role`에 수정 권한을 주지 않음(결과 없음).
- [ ] 예제 테스트 통과 확인
- [ ] 공개 프로젝트 10개를 전후로 비교한다. 중단이 없고, 같은 때 잰 이전 버전보다 시간이 20% 넘게 늘지 않아야 한다. 새로 나온 `재현됨`과 `확인 필요`는 SQL을 읽어 모두 확인한다. 저장소 이름과 찾은 문제는 기록하지 않는다.
- [ ] 새 `확인 필요`(중간)의 절반 이상이 잘못 알린 것이면 멈추고 사용자에게 묻는다.
- [ ] 커밋 `test: cover self promotion`

### Task 5: 새 평가용 예제로 다시 재기

**Files:** Create `fixtures/holdout-4/`. Modify `docs/ACCURACY.md`, `README.md`

지난번에는 예제를 만든 쪽에 브랜치 이름과 커밋 제목이 보여 예제 하나를 빼야 했다. 이번에는 저장소를 보여주지 않는다.

- [ ] 저장소 밖의 빈 폴더에 `SPEC.md`와 예제 형식 설명만 복사한다. 별도 에이전트 하나가 그 폴더에서 취약 5개, 안전 5개를 만든다. 무엇을 고쳤는지 알리지 않는다.
- [ ] 규칙을 커밋한 뒤에 예제를 연다. SQL이 실행되는지와 정답이 기획서에 맞는지만 확인하고 커밋 `test: freeze fourth holdout set`
- [ ] 한 번 돌려 처음 나온 수치를 그대로 적는다. 앞의 82%, 78%, 73%도 남긴다. 이미 본 예제의 결과는 따로 적는다. 결과를 보고 규칙을 고치지 않는다.
- [ ] README와 문서의 한계를 고치고 커밋 `docs: publish fourth accuracy run`

### Task 6: 마지막 확인

- [ ] 단위 테스트, 타입 검사, 빌드, 브라우저 테스트를 전부 돌린다. 메모리가 부족해 중단된 적이 있으므로 브라우저 테스트는 한 번에 하나씩 돌린다.
- [ ] **멈추고 보고한다.** 확인을 받은 뒤 `main`에 합쳐 푸시하고, 배포된 사이트에서 다시 확인한다.

## 이번에 하지 않는 것

- 가입할 때 넣은 `raw_user_meta_data`의 역할을 트리거가 `profiles.role`에 복사하는 경우. 결과는 같지만 가입 과정을 공격해야 해서 방법이 다르다. 다음 후보로 남긴다.
- 팀 구성원 테이블에 스스로 들어가는 경우. 누구나 들어올 수 있는 모임이면 정상이라 실행 결과만으로 구분할 수 없다.
- 회원이 부를 수 있는 함수(RPC)로 권한을 바꾸는 경우, 세 단계 이상의 공격.
- 다른 테이블의 정책을 거쳐서만 권한 테이블에 닿는 경우.
