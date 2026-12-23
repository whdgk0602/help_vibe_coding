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
