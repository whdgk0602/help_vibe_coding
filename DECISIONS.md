# 결정 기록

`[확인 필요]` 항목과 구현 중 내린 결정을 근거와 함께 남긴다.

## M0 (2026-12-23)

### PGlite에서 역할 전환과 RLS가 동작하는가 → 동작함
- `@electric-sql/pglite` 0.6.4(PostgreSQL 19.0)로 확인했다. 같은 시나리오(`src/core/rls/smoke.ts`)를 Node와 브라우저 Worker에서 실행한다.
- 근거: `tests/unit/m0.test.ts`, `tests/unit/smoke.test.ts`, `tests/e2e/m0.spec.ts`

### 확장
- `uuid-ossp`, `pgcrypto`는 PGlite에 포함된 확장 파일을 등록하면 동작한다. 등록하지 않으면 `0A000` 오류가 난다.
- `pg_cron`은 기본 구성에서 `0A000`으로 실패했다. 이런 확장의 실패가 무관한 테이블의 판정을 막지 않게 한다(M1).

### Supabase `public` 테이블 기본 권한 → 두 모드를 둔다
- 공지: 2026-05-30부터 새 프로젝트, 2026-10-30부터 기존 프로젝트에서 새 테이블에 자동 GRANT를 하지 않는다. 기존 테이블의 권한은 유지된다. ([changelog 45329](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically))
- 실제 적용이 끝났는지는 확인하지 못했다. SQL만으로는 테이블을 언제 만들었는지 알 수 없으므로 `legacy`(기본)와 `explicit`을 두고 가정을 결과에 표시한다.

### `WHERE` 없는 UPDATE/DELETE를 Supabase API로 보낼 수 있는가 → 기본 설정에서는 막힘
- Supabase는 API 접속용 `authenticator` 역할에 `safeupdate`를 기본으로 올린다. ([2022 마이그레이션](https://github.com/supabase/postgres/blob/develop/migrations/db/migrations/20220118070449_enable-safeupdate-postgrest.sql), [2026-04 마이그레이션](https://github.com/supabase/postgres/blob/develop/migrations/db/migrations/20260413000000_fix-authenticator-session-preload-libraries.sql))
- 그래서 `WHERE` 없이만 성공하는 변경은 `reproduced`가 아니라 `needs_review`로 둔다. 소스로만 확인했고 실제 Supabase 프로젝트에서 시험하지는 않았다.

### SQL 파서 → 직접 만든 문장 분리기
- `libpg-query` 18.3.0은 Next.js(Turbopack) Worker에서 WASM을 찾지 못했다(404). 필요한 기능은 문장 분리뿐이라 의존성을 추가하지 않는다.

### DB 시작 시간 → M1에서 스냅샷 사용
- 이 PC의 Node에서 새 DB는 3.6~4.8초, `dumpDataDir('none')` 결과를 `loadDataDir`로 불러오면 약 0.6초였다.
- 재검증과 테스트는 호환 환경을 설치한 스냅샷에서 시작한다. 스냅샷은 약 41MB이므로 메모리에만 둔다.

### 도구
- TypeScript는 6.0.3으로 고정한다. 7.0에는 안정된 프로그래밍 API가 없다.
- Playwright는 Windows에서 설치된 Edge를 쓴다. 다른 브라우저는 `PW_CHANNEL`로 지정한다.

## M1 (2026-12-23)

### 계획과 다르게 정한 것
- **1인 1행 테이블의 INSERT:** A의 기존 행은 외래 키를 끈 상태로 지운다. 재시도가 필요 없고 자식 행이 함께 지워지지 않는다.
- **추가 확인:** INSERT 뒤에 A 명의의 행이 실제로 생겼는지 관리자로 확인한다. 트리거가 소유자를 바로잡는 앱을 취약하다고 하지 않기 위해서다.
- **소유권 탈취:** `WITH CHECK`가 소유자를 확인해도 남의 행을 자기 것으로 바꿀 수 있는지 시도한다.
- **컬럼 권한:** 역할이 실제로 읽을 수 있는 컬럼만 보고 민감 정보 노출을 판정한다.
- **공개 읽기 유지:** 쓰기만 재현된 테이블을 고칠 때 기존의 공개 읽기는 유지한다.
- **소유자 후보가 여럿일 때:** 정책으로 좁히고, 안 되면 `user_id` 같은 이름을 우선한다. 그래도 모르면 `null`이다.
- **`Finding.note`:** GRANT가 없어 이전 기본 권한을 가정한 결과에만 붙인다.

### 알려진 한계
- 테스트 데이터를 만들 수 없는 CHECK(정규식 등)가 있으면 그 테이블과 참조하는 테이블은 판정 불가가 된다.
- 여러 컬럼을 묶은 외래 키, `public` 이외의 스키마는 점검하지 않는다.
- 뷰와 `SECURITY DEFINER` 함수는 실행하지 않고 경고만 한다.
- 정책에 `OR`로 붙은 넓은 조건은 수정안이 바꾸지 않는다. 재검증에서 실패로 표시된다.

### 독립 검토 후 고친 것
직접 만든 예제 10개는 모두 통과했지만, 실제 앱에 가까운 SQL로 검토하니 아래 문제가 나왔다. 재현 사례는 `tests/unit/realistic.test.ts`, `tests/unit/fix-safety.test.ts`에 있다.

| 문제 | 해결 |
|---|---|
| 덤프의 `SET row_security = off` 때문에 전부 통과 | 마이그레이션 뒤 세션 설정 초기화 |
| 소프트 삭제·공개 여부 조건이 있으면 잘못 통과 | 평범한 상태로 시드하고, 정책 조건에 맞춘 상태로 한 번 더 공격 |
| 트리거가 행을 바꾸면 읽기를 놓침 | 기본 키로 행을 식별하고 시드 뒤에 다시 읽음 |
| 테스트 회원이 관리자가 되어 잘못된 재현 | 권한이 낮은 역할 값을 먼저 사용 |
| 수정 SQL이 비회원에게 읽기를 열어 줌 | 기존 역할과 조건을 유지하고, 새로 열린 접근이 있으면 실패로 판정 |
| 수정 SQL이 관리자·팀 정책을 지움 | 요청자를 구분하지 않는 정책만 교체 |
| `COPY ... FROM stdin`에서 멈춤 | 실행하지 않고 건너뜀 |
| 무관한 구문의 실패로 전체가 판정 불가 | 역할, `auth.users` 컬럼 보강, 실패 범위 세분화 |

- 행이 특정 상태일 때만 뚫리면 `needs_review`로 두고, 수정·삭제·추가면 심각도를 높음으로 한다. 의도한 공개인지 코드만으로 알 수 없기 때문이다.
- 원인이 `OR`나 사용자 함수에 섞여 있으면 수정 SQL을 만들지 않고 정책 이름을 안내한다.
- 재검증은 팀원·관리자의 정상 접근을 직접 시험하지 않는다. 그 정책을 건드리지 않는 것으로 대신한다.

## M2 (2026-12-23)

### 외부 전송 차단 → CSP를 응답 헤더로 보낸다
- `<meta>`로 지정한 CSP는 페이지만 막고 Worker의 외부 요청은 막지 못했다. 응답 헤더로 보내면 둘 다 막혔다(Edge에서 실험).
- 그래서 응답 헤더를 설정할 수 있는 곳에만 배포한다(`vercel.json`). GitHub Pages는 쓸 수 없다. `tests/e2e/privacy.spec.ts`가 같은 헤더로 확인한다.

### PGlite를 불러오지 못할 때
- WASM 요청이 실패하면 `PGlite.create()`가 끝나지 않는다. Worker에서 처리되지 않은 오류를 잡아 바로 알린다.

### 체험 시간 (이 PC, Edge)
- 열자마자 누르면 약 9초, 8초 읽고 누르면 약 3초, 재검증은 약 1초. 그래서 화면을 열 때 DB를 미리 준비한다.
