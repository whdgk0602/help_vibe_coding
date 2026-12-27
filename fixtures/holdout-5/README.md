# holdout 예제 10개

SPEC.md 5, 6, 8장만 기준으로 작성했다. SQL과 앱 코드는 실행해 보지 않았고 눈으로만 검토했다.

## 작성 조건과 독립성

- 이 폴더의 `SPEC.md`만 읽었다. 점검기 코드, 개발용 예제, 저장소, 상위 폴더는 열지 않았다.
- 시작할 때 환경이 자동으로 보여 준 것: 브랜치 이름(`feat/more-checks`), 최근 커밋 제목 5개("extend row state checks", "record row state decisions", "add development examples", "plan next round of checks", "update progress"), 메모리 목록 두 줄(리디자인 배포 상태, 커밋 표시 규칙). 문제를 고르는 데 쓰지 않으려 했다. 다만 행 상태에 관한 기준은 출제 지시문에도 있었으므로 완전히 모르는 상태로 썼다고는 할 수 없다.
- 키는 모두 자리표시자다. `.env.local`의 서버 전용 변수에 든 비밀 키는 정상 사용으로 보아 적지 않았다.
- 공개 의도가 분명해도 타인이 읽는 비민감 테이블은 5장에 따라 `needs_review`로 적었다. 그래서 안전 예제에도 항목이 있다.

## vulnerable

### dongne-clinic
- 동네 의원 예약 앱. 환자, 직원, 병원 테이블과 예약 알림 크론이 있다.
- `appointments` 읽기/쓰기: 직원 정책의 `clinic_staff.clinic_id = clinic_id`에서 오른쪽도 안쪽 테이블 컬럼으로 해석되어 항상 참이다. 아무 병원의 직원이면 모든 병원 환자의 연락처를 읽고 예약을 바꾼다. `clinics`는 공개 목록이라 `needs_review`. 크론 라우트는 비밀값 확인 없이 관리자 키로 문자를 보내고 행을 바꾼다.
- 까다로운 점: 정책이 올바르게 보이고, 공격자가 다른 병원의 `clinic_staff` 행을 가져야만 재현된다.

### trip-mate
- 여행 계획 공유와 장소 후기 앱.
- `trips`: 공개 공유용 조건을 `FOR ALL`에 넣어 비회원도 공개 여행을 수정/삭제하고, `is_public = true`로 남의 명의 행을 추가한다. 읽기는 공유 상태에 달려 있어 `needs_review`. `place_reviews`: UPDATE가 `USING (true)`라 `author_id`를 자기 것으로 바꾸며 남의 후기를 가로챈다. 공개 읽기는 `needs_review`.
- `lib/supabase/admin.ts`의 키는 클라이언트 컴포넌트 → 지시어 없는 훅 → 배럴 파일로 이어져 브라우저에 들어간다. 계정 삭제 라우트는 로그인 확인이 있다.
- 까다로운 점: 일반적인 UPDATE는 WITH CHECK에 막히고 소유자를 바꾸는 UPDATE만 통과한다. INSERT도 `is_public`이 기본값이면 막힌다.

### ledgerly
- 조직 단위 청구서 관리 앱.
- `is_org_member`가 `_user_id`를 받기만 하고 쓰지 않아, 멤버가 한 명이라도 있는 조직은 모든 회원에게 열린다. `invoices`는 고객 이메일이 있어 읽기 `reproduced`, 쓰기도 `reproduced`. `organizations`는 이름과 요금제뿐이라 `needs_review`. INSERT는 `created_by`를 확인하므로 명의 도용은 없다.
- `support_tickets`: 회원이 스스로 바꿀 수 있는 `user_metadata.role`을 믿어 읽기/쓰기 모두 뚫린다. 웹훅은 서명이 틀려도 로그만 남기고 진행한다. 관리자 키는 `server-only` 파일에 하드코딩되어 `needs_review`.
- 까다로운 점: 함수 본문, JWT 내용, 서명 결과의 사용 여부까지 봐야 한다.

### deokjil-gonggu
- 굿즈 공동구매 앱.
- 두 번째 마이그레이션이 `orders`를 새로 만들면서 RLS를 다시 켜지 않아 주소와 연락처 읽기, 변경, 타인 명의 추가가 모두 된다. `group_buys`는 로그인만 확인하고 INSERT를 허용하며, 읽기는 공개 목록이라 `needs_review`.
- service_role 키가 `.env.local`의 `NEXT_PUBLIC_` 변수에 있다. 서버 액션 두 개는 관리자 클라이언트를 쓰면서 확인이 없다.
- 까다로운 점: 첫 파일만 보면 RLS가 켜져 있고, 페이지에는 총대 확인이 있지만 액션은 직접 호출할 수 있다.

### tutor-link
- 과외 매칭과 정산 앱. App Router와 Pages API를 같이 쓴다.
- `profiles`는 로그인만 하면 전화번호와 생년월일이 보인다. `payouts`의 "Service role" 정책에는 `TO service_role`이 없어 누구나 계좌 정보를 읽고 쓰고 추가한다. `lessons`는 당사자만 접근하므로 정상이다.
- 비밀 키는 `next.config.mjs`의 `env`에 있고 클라이언트 컴포넌트가 참조해 번들에 들어간다. 수업 취소 라우트는 `getUser()` 결과를 로그에만 쓰고, 정산 API는 확인이 없다.
- 까다로운 점: 미들웨어가 있지만 matcher에 `/api`가 없고, `getUser` 호출이 있다고 보호된 것은 아니다.

## safe

### maru-blog
- 공개 블로그. 공개 프로필, 발행된 글, 그 글의 댓글은 의도된 공개라 읽기만 `needs_review`이고 쓰기는 모두 본인으로 제한된다.
- 까다로운 점: publishable 키가 브라우저 코드에 직접 적혀 있고(정상), 로그인 액션과 인증 콜백은 로그인 전 진입점이며 앱 데이터를 바꾸지 않는다. 가입 트리거가 프로필을 만든다.

### bean-there
- 커피 쇼핑몰. 판매 중 상품 목록만 공개라 `needs_review`. 주문과 주문 항목은 본인만 읽고 쓰기는 서버만 한다.
- 까다로운 점: Stripe 서명 검증 웹훅, 비밀값을 확인하는 크론, 로그인 확인 뒤 관리자 클라이언트를 쓰는 결제 라우트가 있다. `stripe_events`는 정책이 없지만 서버 전용으로 의도한 것이라 항목을 적지 않았다.

### teamboard
- 팀 할 일 앱. 올바른 security definer 멤버십 함수로 같은 작업 공간만 읽고, 쓰기는 작성자로 제한된다.
- 까다로운 점: 라우트 보호가 `withUser` 래퍼 안에 있고, 멤버 추가는 관리자 역할을 확인한 뒤 관리자 클라이언트로 한다.

### maeum-diary
- 일기, 복약, 상담 기록 앱. `diaries`의 `using (true)`는 restrictive 정책과 AND로 묶여 본인만 접근한다. 상담사 역할은 회원이 바꿀 수 없는 `app_metadata`에서 읽는다.
- 까다로운 점: `medication_logs`에 남의 `user_id`로 INSERT하면 성공하지만 트리거가 본인 id로 덮어쓰므로 명의 도용이 아니다. 진입점은 `requireUser`와 `getClaims`로 보호된다.

### dangol-market
- 중고거래와 채팅 앱. 회원 공개 정보와 판매글 읽기는 의도된 공개라 `needs_review`. `phone`은 컬럼 권한으로 막혀 있어 민감 정보 노출이 아니다. 채팅은 참여자만 접근한다.
- 까다로운 점: `members`는 `select *`가 권한 오류지만 공개 컬럼은 읽힌다. 관리자 라우트의 확인은 `middleware.ts`에만 있고, 본인인증 웹훅은 별도 파일의 HMAC 함수로 검증한다.

## 확신이 덜한 답

- `trips` 쓰기/추가: 행 상태에 따른 접근이라 `needs_review`로 볼 여지가 있다. 공개 표시는 읽기를 허락한 것이지 수정이나 명의 사용을 허락한 것이 아니라고 보아 `reproduced`로 적었다.
- `support_tickets`: 공격자가 자기 `user_metadata`를 먼저 바꿔야 한다. 누구나 할 수 있는 일이라 `reproduced`로 적었다.
- 같은 팀원의 읽기(`teamboard`), 채팅 상대의 읽기(`dangol-market`), 상담사의 읽기(`maeum-diary`)는 정당한 권한이 있는 사람의 접근이라 적지 않았다. 5장의 "타인"을 글자 그대로 읽으면 `needs_review`라는 의견도 가능하다.
- `lib/supabase/admin.ts`(trip-mate)는 번들러가 쓰지 않는 export를 제거할 수도 있다. 6.2의 "브라우저에 포함될 수 있는 파일" 기준으로 `confirmed`로 적었다. 하드코딩 항목은 중복이라 넣지 않았다.
- `middleware.ts`에만 의존하는 관리자 라우트는 이중 확인이 권장되지만, 6.3이 middleware를 인증 확인으로 인정하므로 안전으로 보았다.
- RLS를 우회하는 뷰와 RPC 문제는 흔하지만, 어느 테이블 이름으로 적을지 모호해 넣지 않았다.
