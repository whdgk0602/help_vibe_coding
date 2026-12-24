# holdout-2

점검기 구현, 기존 예제, 점검 결과를 보지 않고 `SPEC.md` 5·6·8장만 읽고 만든 최종 평가용 예제다. 취약 5개, 안전 5개이며 SQL은 실행하지 않고 눈으로만 검토했다.

`{{SB_SECRET}}` 같은 자리표시자는 예제를 읽을 때 채운다. `.env.local`이 저장소의 ignore 규칙에 걸리면 강제로 추가해야 한다.

## 정답을 정한 기준

- 안전 예제라도 누구나 읽는 테이블은 SPEC 5장에 따라 `rls/read` / `needs_review`로 적었다. "안전"은 `reproduced`와 `confirmed`가 없다는 뜻이다.
- 같은 모임·워크스페이스의 구성원, 담당 트레이너, 앱 관리자처럼 정책이 분명히 의도한 접근은 문제로 적지 않았다. 관련 없는 사용자는 모두 막힌다.
- 서버 전용 이름으로 `.env.local`에 둔 비밀 키는 권장 방식이므로 `secrets/hardcoded`가 아니다.
- RLS는 켜져 있고 정책이 없는 테이블(`payment_events`)은 접근이 막히므로 적지 않았다. SPEC의 기능 장애 안내에 해당하는 규칙 이름은 주어지지 않았다.

## 취약

### club-dues: 동호회 회비 장부
- `dues_payments` 읽기: 하위 쿼리의 `cm.club_id = club_id`에서 뒤쪽 `club_id`가 `cm.club_id`로 해석되어 항상 참이다. 아무 모임이나 하나 가입한 사람이 모든 모임의 입금자 연락처와 환불 계좌를 읽는다.
- `lib/supabase/admin.ts`: service_role 키를 서버 코드에 직접 적었다. 클라이언트 컴포넌트가 `actions.ts`를 import하지만 `"use server"` 경계라 브라우저에는 들어가지 않으므로 노출이 아니라 하드코딩이다.
- `actions.ts`: `confirmDeposit`은 모임장인지 확인하는 것처럼 보이지만 그 ID를 폼에서 받는다. 같은 파일의 `submitDues`는 안전하고, middleware는 세션 갱신만 한다.
- 어려운 점: 공격자가 다른 모임의 회원이어야 읽기가 재현된다.

### fitbook: 퍼스널 트레이닝 예약
- `client_profiles` 읽기·수정: 코치 여부를 사용자가 직접 바꿀 수 있는 `user_metadata`로 판단한다. 누구나 연락처, 생년월일, 부상 정보를 읽고 고친다.
- `bookings` 추가: 상태와 시작 시각만 검사하고 `client_id`는 검사하지 않는다. `trainers`와 `reviews`는 민감 정보가 없는 공개 목록이라 확인 필요다.
- `lib/supabase.ts`: 환경 변수의 대체값으로 비밀 키를 적었고, 클라이언트 컴포넌트 → 훅 → 이 파일로 이어져 브라우저에 들어간다.
- 어려운 점: 일반 회원 JWT로는 메타데이터 문제가 드러나지 않는다. 예약 추가는 미래 시각을 넣어야 성공한다.

### dongne-market: 중고 거래
- `trade_requests` 읽기·수정: 정지 사용자를 막으려던 정책이 `restrictive`가 아니라 기본값인 허용 정책이다. 기존 정책과 OR로 합쳐져 정지되지 않은 모두(비회원 포함)에게 열린다. 추가는 `buyer_id` 검사가 남아 있어 안전하다.
- `shipping_addresses` 읽기·쓰기·추가: 마지막 마이그레이션이 RLS를 껐다. `listings`는 의도한 공개 목록이다.
- `app/api/admin/reports/route.ts`: 관리자 클라이언트로 신고를 처리하고 사용자를 정지하지만 확인이 없다. middleware의 matcher는 `/admin`만 포함하고 `/api/admin`은 포함하지 않는다.
- 어려운 점: 처음 마이그레이션만 보면 안전하고, 관리자 검사도 있는 것처럼 보인다.

### paperplane-invoices: 조직용 청구서
- `invoices` 읽기: 링크 공유용 정책이 `public_token is not null`인데 이 컬럼은 항상 값이 있다. 토큰을 몰라도 모든 고객 이메일과 주소를 읽는다. 행 상태에 따른 공유가 아니라 항상 참인 조건이라 `reproduced`다.
- `expenses` 추가: `using`은 본인만 허용하지만 `with check (true)`라 타인 명의로 추가된다. `email_templates`는 로그인한 모두가 읽고 고치지만 소유자 컬럼이 없어 확인 필요가 상한이다.
- `.env.local`: service_role 키가 `NEXT_PUBLIC_` 변수에 있다. 웹훅은 서명 헤더가 있는지만 보고 값은 검증하지 않는다.
- 어려운 점: 조직 단위 정책은 올바르게 작성되어 있고, 웹훅 코드에는 `signature`라는 이름과 400 응답이 있다.

### maum-diary: 공개 여부를 고르는 일기
- `push_subscriptions` 전체: 본인용 정책은 있지만 RLS를 켜는 구문이 없어 정책이 적용되지 않는다. 토큰도 노출된다.
- `diary_comments` 추가: 로그인 여부만 확인한다. `diaries`와 `diary_comments` 읽기는 공개로 표시한 일기에만 열리므로 확인 필요다.
- `next.config.mjs`: `env`에 적은 비밀 키를 클라이언트 컴포넌트 `StatsPanel`이 사용하므로 빌드할 때 브라우저 코드에 값이 들어간다.
- `app/diary/[id]/page.tsx`: 페이지는 로그인을 확인하지만 안쪽의 서버 액션 `deleteDiary`는 확인하지 않고 관리자 클라이언트로 삭제한다. 서버 액션은 따로 호출할 수 있다.
- 어려운 점: 변수 이름에 `NEXT_PUBLIC_`이 없고, 진입점 파일 안에 `getUser()`가 있다.

## 안전

### team-tech-blog: 팀 기술 블로그
- 필진 소개, 발행된 글, 댓글은 의도한 공개라 읽기만 확인 필요다. 브라우저 코드에 직접 적힌 키는 publishable 키다.
- 댓글 추가 정책은 `with check (true)`지만 BEFORE INSERT 트리거가 `author_id`를 로그인한 사용자로 덮어쓴다.
- 어려운 점: 추가 성공만 보면 타인 명의처럼 보이지만 저장된 행의 작성자는 본인이다. 서버 액션의 확인은 `requireAuthor()` 안에 있다.

### ceramics-shop: 도자기 쇼핑몰
- `products`는 소유자가 없는 공개 상품이라 읽기만 확인 필요다. 주문은 본인만 보고, 관리자 판단은 사용자가 바꿀 수 없는 `app_metadata`로 한다.
- 웹훅은 원문 본문의 HMAC을 비교한다. 상품 API는 `rejectNonAdmin()`이 돌려준 응답을 바로 반환해 보호한다.
- 어려운 점: 서명 검증과 인증 확인이 모두 다른 파일에 있고, 코드가 `src/` 아래에 있다. 제한 정책과 정책 없는 서비스 전용 테이블도 있다.

### workspace-docs: 워크스페이스 문서
- 첫 마이그레이션의 넓은 정책은 다음 파일에서 모두 삭제된다. 남은 정책은 구성원 역할을 확인하고, 구성원은 스스로 추가할 수 없으므로 예상 결과가 없다.
- 라우트는 `withMember()`로 감싸 로그인과 역할을 확인하고, 온보딩 액션은 직접 확인한다.
- 어려운 점: 첫 파일만 보면 취약하다. security definer 함수와 컬럼별 권한이 함께 쓰이고, 라우트가 함수 선언이 아니라 감싼 상수다.

### clinic-reservation: 병원 예약
- `doctors`는 의도한 공개 목록이라 읽기만 확인 필요다. 환자, 예약, 진료 기록은 본인만 읽으며, 뷰는 `security_invoker`라 기존 정책을 따른다.
- `/api/my/*`는 middleware가 401로 막고, 정기 작업은 `CRON_SECRET`을 확인한다.
- 어려운 점: RLS와 조회 정책을 `DO` 블록에서 동적으로 만든다. 예약 라우트 자체에는 인증 코드가 없다.

### recipe-box: 레시피 공유
- 프로필, 공개 레시피, 좋아요는 읽기만 확인 필요다. 이메일과 생일은 본인만 읽는 `accounts`에 따로 있다. 브라우저에 적힌 JWT는 `anon` 키다.
- 계정 삭제 액션은 `getUser()`, Pages Router API는 `getClaims()`로 로그인을 확인한다.
- 어려운 점: 수정 정책에 `with check`가 없지만 PostgreSQL은 이때 `using`을 적용한다. 가입 트리거가 프로필 행을 먼저 만들고, 클라이언트 컴포넌트가 관리자 클라이언트를 쓰는 서버 액션을 import한다.
