# 최종 평가용 예제 (holdout)

점검기 구현을 보지 않고 `SPEC.md` 5, 6, 8장만 근거로 만든 예제다. 규칙을 조정할 때 이 폴더의 결과를 보지 않는다.

- 키 자리에는 `{{SB_SECRET}}`, `{{SERVICE_ROLE_JWT}}`, `{{SB_PUBLISHABLE}}`, `{{ANON_JWT}}`만 쓴다. 실제 값은 불러올 때 채운다.
- `expected.json`에는 통과가 아닌 결과만 적는다. 안전 예제에도 의도적으로 공개한 테이블의 `rls/read` `needs_review`는 들어간다.
- SQL은 실행해 보지 않고 눈으로만 검토했다.

## 취약 (`vulnerable/`)

### dental-booking
치과 예약 서비스(한국어).
- `appointments` 읽기: 나중에 추가된 직원용 정책이 로그인 여부만 봐서 모든 회원이 이름, 전화번호, 생년월일을 읽는다. 쓰기: UPDATE 정책의 `or status in (...)` 때문에 기본 상태(`requested`)인 남의 예약을 바꿀 수 있다. `clinics`(소유자 없음)와 `reviews`는 민감 정보가 없는 공개 읽기라 확인 필요다.
- `reschedule/route.ts`: `getUser()`를 부르고 401 응답도 만들지만 `return`이 없어 관리자 클라이언트까지 그대로 진행한다.
- 까다로운 점: 첫 마이그레이션만 보면 안전하고, 쓰기 구멍은 행의 상태값에 달려 있다. 인증 코드는 있으나 효과가 없다. `app/api/clinics`(공개 조회)와 `app/reviews/actions.ts`(정상 확인)는 보고하면 안 된다.

### splitmate
여행 경비 정산 앱(영어).
- `expenses` 읽기: 하위 쿼리의 `trip_id = trip_id`가 양쪽 모두 `trip_members`의 컬럼으로 해석되어, 아무 여행에나 속한 회원이면 모든 경비와 이메일, IBAN을 읽는다. `settlements` 추가: 로그인 여부만 확인해 `from_user`에 남을 넣을 수 있다.
- `lib/supabase/elevated.ts`: 하드코딩된 비밀 키가 `"use client"` 컴포넌트 → 지시문 없는 훅 → 배럴 파일을 거쳐 브라우저에 들어간다.
- 까다로운 점: 읽기 정책은 겉보기에 멀쩡하고, 공격자에게 자기 `trip_members` 행이 있어야 재현된다. `trips`, `trip_members`는 안전하다.

### pawsit
반려동물 돌봄 중개(영어, 대시보드에서 복사한 듯한 대문자 SQL, `src/` 구조).
- `sitter_listings` 쓰기: `USING (true)`와 소유자 `WITH CHECK` 조합이라 `sitter_id`를 자기 것으로 바꾸면서 남의 행을 빼앗을 수 있다. 읽기는 공개 목록이라 확인 필요다. `bookings` 읽기: 사용자가 직접 바꿀 수 있는 `user_metadata.role`로 관리자를 판별해, 누구나 주소와 현관 비밀번호를 읽을 수 있다.
- `actions.ts`: `createListing`은 로그인 확인이 있지만 `deleteListing`은 확인 없이 관리자 클라이언트로 지운다. 화면에서 버튼을 숨기는 것은 보호가 아니다.
- 까다로운 점: 다른 컬럼만 바꾸는 UPDATE는 막히므로 소유자까지 바꿔 봐야 한다. `bookings`는 공격자의 JWT에 `user_metadata`를 넣어야 재현된다. `favorites`는 `WITH CHECK`가 없어도 `USING`이 대신 적용되어 안전하다.

### letterly
뉴스레터 서비스(한국어, app과 pages 라우터 혼용).
- `subscribers`: 처음에는 올바르게 막았지만 마지막 마이그레이션이 RLS를 꺼서 이메일 읽기, 변경, 남의 명의 추가가 모두 된다. `issue_comments` 추가: `FOR ALL` 정책의 `WITH CHECK (true)` 때문에 남의 이름으로 댓글을 쓸 수 있다. 남의 댓글 수정과 삭제는 `USING`이 막는다. `newsletters`, `issues`, `issue_comments`의 공개 읽기는 확인 필요다.
- `.env.local`: `NEXT_PUBLIC_` 변수에 service_role 키가 들어 있다. `pages/api/issues/send.ts`는 로그인 확인이 없고, resend 웹훅은 서명 헤더가 있는지만 보고 검증하지 않는다.
- 까다로운 점: 마이그레이션 최종 상태를 봐야 하고, 서명이라는 단어만으로 통과시키면 안 된다. `issues`는 소유자가 부모 테이블에 있다. 같은 `.env.local`의 anon 키는 정상이다.

### invoice-desk
청구서 관리 SaaS(영어).
- `customers`: 정책은 네 개 다 있지만 RLS를 켜지 않아 정책이 적용되지 않는다(읽기, 쓰기, 추가 모두 재현). `invoices` 읽기: 공유 링크용 조건 `share_token is not null`이 기본값 때문에 항상 참이라 비회원도 전체를 읽는다.
- `next.config.js`: `env` 값은 이름에 `NEXT_PUBLIC_`이 없어도 브라우저 번들에 치환되고, `CustomerImport.tsx`가 실제로 사용한다. `export/route.ts`의 비밀 키는 서버 전용이라 하드코딩(확인 필요)이고 로그인 확인은 정상이다. `remind/route.ts`는 인증이 없고 middleware의 matcher도 `/api`를 포함하지 않는다.
- 까다로운 점: 정책 존재와 RLS 활성화의 차이, `next.config.js`를 통한 노출, middleware가 있지만 적용되지 않는 경로.

## 안전 (`safe/`)

### haru-blog
개인 블로그(한국어). 공개 콘텐츠와 공개 키의 기준 예제다.
- `profiles`, `posts`, `comments`는 의도적으로 공개한 테이블이고 민감 컬럼이 없어 읽기만 확인 필요다. 초안은 작성자만 읽고, 쓰기는 모두 본인으로 제한된다.
- 서버 액션은 `requireUser()`가 `redirect()`로 실행을 끊는다. 로그인 액션은 데이터를 바꾸지 않으므로 대상이 아니다. 브라우저에 하드코딩된 publishable 키는 정상이다.
- 까다로운 점: `auth.users` 트리거가 프로필을 자동으로 만들고, 소유자 외래 키가 `profiles`를 거치며, 공개 여부가 `status` 값에 달려 있다.

### roastery-shop
원두 쇼핑몰(영어, `src/` 구조).
- `products`는 공개 상품 목록이라 읽기만 확인 필요다. 관리자 정책은 사용자가 바꿀 수 없는 `app_metadata`를 쓴다. 주소와 주문은 본인만 보고, `order_items`는 부모 주문을 통해 막는다.
- Stripe 웹훅은 `constructEvent`로 원문 서명을 검증한 뒤에만 관리자 클라이언트를 쓴다. `.env.local`의 anon 키는 공개용이고, service_role 키는 서버 전용 환경변수라 정상 위치다.
- 까다로운 점: 웹훅에는 `getUser`가 없고, 공개 변수와 비밀 변수가 한 파일에 있다.

### teamboard
팀 할 일 관리(영어).
- 팀 자료는 `security definer` 함수 `is_team_member`로 같은 팀원에게만 보인다. 가입은 초대 코드를 확인하는 함수로만 된다. 작업의 추가와 변경은 작성자 본인만 가능하다. 팀에 속하지 않은 사람은 아무것도 읽지 못한다.
- API는 고차 함수 `withUser`가 감싸고, cron은 `CRON_SECRET`이 비어 있어도 거부한다. 클라이언트의 `import type`은 빌드에서 사라지므로 서버 파일이 브라우저에 들어가지 않는다.
- 까다로운 점: 정책 속 함수 호출, `security_invoker` 뷰, 래퍼 방식 인증, 비밀 값 비교 방식의 보호. 팀원끼리 서로의 작업을 읽는 것은 의도된 공유다.

### mind-diary
감정 일기 앱(한국어).
- 초기의 전체 허용 정책을 출시 전 마이그레이션에서 정리한다. `diaries`는 정책을 교체하고, `mood_logs`는 `using (true)` 정책이 남아 있지만 `as restrictive` 소유자 정책과 AND로 묶여 본인 행만 접근된다. `emergency_contacts`는 `do` 블록의 동적 SQL로 RLS와 정책을 얻는다.
- 서버 액션은 `getClaims()` 확인 후 예외를 던지는 함수, `pages/api/mood.ts`는 `user === null` 검사로 보호한다.
- 까다로운 점: 중간 마이그레이션만 보거나 `using (true)`, `with check (true)` 글자만 찾으면 오탐이 난다. 전화번호 정규식과 순번 제약도 있다.

### dungji-market
동네 중고거래(한국어).
- `listings`는 공개 매물이라 읽기만 확인 필요다. 전화번호와 주소는 `private_contacts`로 분리해 본인만 본다. 채팅은 방 참여자만 읽고, 보내는 사람은 본인이어야 한다.
- 관리자 API에는 인증 코드가 없지만 middleware가 `/api/admin/:path*`에서 `app_metadata.role`을 확인하고 403으로 끊는다. 결제 웹훅은 HMAC 서명을 직접 검증하고 비밀 값이 없으면 거부한다.
- 까다로운 점: 구매자가 방을 만들 때 `seller_id`에 남이 들어가지만 외래 키로 실제 판매자만 허용되는 정상 동작이며 명의 도용이 아니다. `chat_rooms`는 사용자 컬럼이 두 개이고 서로 달라야 한다.
