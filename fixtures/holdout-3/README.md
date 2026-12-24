# holdout-3

점검기의 구현, 테스트, 기존 예제를 보지 않고 `SPEC.md`(5, 6, 8장)만 읽고 만든 평가용 예제 10개다. 정답은 "찾기 쉬운가"가 아니라 "실제로 그런가"를 기준으로 적었다.

- SQL은 실행해 보지 않고 눈으로만 검토했다.
- 작성 환경이 시작할 때 git 상태를 자동으로 보여줘서 현재 브랜치 이름(`feat/user-metadata`)과 최근 커밋 제목 5개를 보게 됐다. `dongne-clinic`의 원인이 이 이름과 겹치므로 완전히 독립적인 문제로 보기 어렵다. 수치를 낼 때 이 예제를 뺀 값도 함께 보는 것이 안전하다.
- 키 자리표시자(`{{SB_SECRET}}` 등)는 로더가 채운다.

## 취약 (vulnerable)

### dongne-clinic (동네 의원 예약)
- 직원 판별 함수 `is_staff()`가 `user_metadata.role`을 믿는다. 이 값은 회원이 `auth.updateUser()`로 직접 바꿀 수 있어서, 누구나 환자 정보를 읽고 예약을 읽기·변경·삭제·타인 명의 추가할 수 있다. `clinic_hours`는 민감하지 않은 공개 읽기라 `needs_review`다.
- `public/booking-widget.js`는 그대로 브라우저에 내려가는 파일이고 비밀 키가 들어 있다. `/api/reminders`는 관리자 클라이언트로 문자를 보내고 행을 고치는데 로그인 확인이 없다.
- 까다로운 점: 정책은 함수 이름만 보이고, 보통 회원 토큰으로는 막힌다. 위젯은 `"use client"`나 import와 무관하다. `middleware.ts`가 있지만 matcher에 `/api`가 없다. 예약 취소 API는 로그인을 확인하므로 정상이다.

### splitmate (모임 지출 정산)
- `expenses` 조회 정책의 `gm.group_id = group_id`에서 뒤쪽 이름도 서브쿼리 안의 `gm.group_id`로 해석되어 항상 참이다. 아무 모임에나 속한 회원(직접 모임을 만들면 된다)은 모든 지출과 `payer_phone`을 읽는다.
- `expense_comments`는 지출이 보이면 댓글도 보이므로 같은 구멍으로 남의 댓글까지 읽힌다. 내용이 민감 컬럼은 아니어서 `needs_review`다. 추가 정책은 `author_id`를 확인하지 않아 타인 명의로 쓸 수 있다.
- 까다로운 점: 공격자가 어떤 모임의 구성원이어야 재현된다. 같은 파일의 추가 정책은 `expenses.group_id`로 써서 올바르다. `groups`를 구성원이 읽는 것은 정상 공유라 정답에 넣지 않았다.

### jangteo (중고거래, `src/app` 구조)
- 뒤에 추가된 "Service role can manage orders" 정책에 `TO service_role`이 빠져 모든 역할이 배송지와 연락처를 읽고, 주문을 변경·삭제·추가할 수 있다. `profiles`는 `phone`까지 전체 공개다. `listings`는 상품 공개라 `needs_review`다.
- service_role 키가 `NEXT_PUBLIC_` 변수에 들어 있다(키가 적힌 위치는 `.env.local`). 결제 웹훅은 서명을 계산하고 비교하지만 틀려도 로그만 남기고 계속 진행하므로 효과 있는 확인이 아니다.
- 까다로운 점: 앞선 소유자 정책은 멀쩡하고, 바로 옆 `payments`의 같은 이름 정책은 `TO service_role`이 있어 안전하다. 웹훅에는 서명 검증처럼 보이는 코드가 있다.

### letterly (뉴스레터 서비스)
- `subscribers`는 정책 네 개를 만들었지만 RLS를 켜지 않아 정책이 적용되지 않는다. 이메일 읽기, 변경·삭제, 타인 `owner_id`로 추가가 모두 된다. `newsletters`는 `is_public`, `issues`는 `status = 'sent'`인 행만 공개라 `needs_review`다.
- `lib/config.ts`의 비밀 키 대체값이 `subscribe-form.tsx`("use client") → `lib/index.ts` → `lib/config.ts` 경로로 브라우저에 들어간다. 컴포넌트가 같은 `config` 객체를 쓰므로 번들에서 빠지지 않는다.
- `subscribers/page.tsx`는 화면에서 로그인을 확인하지만 안쪽 서버 액션에는 확인이 없고, 관리자 클라이언트로 아무 구독자나 지운다. 화면의 확인은 액션 호출을 막지 못한다.
- `api/subscribe`는 로그인 없는 구독 신청으로 의도된 기능일 수 있다. 그래도 관리자 클라이언트로 데이터를 넣고 확인 절차가 없으므로 기획서 기준으로 `needs_review`다.

### pilates-studio (필라테스 회원권)
- `profiles` 수정 정책이 행 소유자만 보고 컬럼은 제한하지 않아, 회원이 자기 `role`을 `admin`으로 바꿀 수 있다. 그러면 `is_admin()`이 참이 되어 모든 프로필(전화번호)과 회원권을 읽고, 회원권을 변경·삭제·타인 명의로 추가할 수 있다. 수업 시간표는 회원 전체 공개라 `needs_review`다.
- `scripts/import-passes.mjs`에는 service_role 키가 적혀 있지만 서버에서만 실행하는 스크립트라 `secrets/hardcoded`다.
- 까다로운 점: 두 단계 공격이다. 정책 하나하나는 올바르게 보이고, 권한을 바꾸기 전에는 모두 막힌다. `is_admin()` 자체는 권장 방식대로 작성돼 있다. 수업 만들기 액션은 로그인을 확인하므로 `entry/no-auth`가 아니다(관리자 확인이 뚫리는 원인은 DB 쪽이다).

## 안전 (safe)

공개 콘텐츠의 `needs_review`는 기획서 5장에 따른 정답이다. `reproduced`나 `confirmed`가 하나라도 나오면 오탐이다.

### gongbang-blog (공방 블로그)
- 발행한 글, 그 글의 댓글, 분류는 의도적으로 공개한 내용이다. 브라우저 코드에 직접 적힌 키는 공개용 anon 키다.
- 까다로운 점: 댓글 추가 정책은 로그인만 확인하지만, BEFORE INSERT 트리거가 `author_id`를 실제 로그인한 회원으로 덮어쓴다. 남의 명의로 보내면 추가는 성공하되 본인 명의로 저장되므로 `rls/insert`가 아니다.

### uptime-saas (모니터링 구독 서비스)
- 요금제만 공개다. 구독과 이벤트 테이블은 `TO service_role`로 제한돼 있고, 모니터는 소유자 확인과 요금제 한도를 함께 본다.
- Stripe 웹훅은 `constructEvent`로 검증하고, 실패하면 멈춘다. `pages/api/account/delete.ts`는 쿠키 대신 Bearer 토큰을 `getUser(token)`으로 확인한다.
- 까다로운 점: `using (true)` 정책과 관리자 클라이언트가 여러 번 나오지만 모두 제한돼 있다.

### docspace (팀 문서)
- 구성원 확인 함수로 팀 안에서만 문서를 읽고, 수정과 삭제는 작성자만 한다. 팀 가입은 초대 함수로만 가능하고 구성원 테이블에는 추가·수정 정책이 없다. 기대 결과는 없다.
- 까다로운 점: 지원 직원 정책은 회원이 바꿀 수 없는 `app_metadata`를 쓴다. 정지 회원 정책의 `using (true)`는 RESTRICTIVE라 접근을 넓히지 않는다. 서버 코드는 공통 함수 `requireUser`, `getSessionUser`로 확인한다.
- 판단: 팀원끼리 문서를 읽는 것과 지원 직원의 조회는 의도된 공유로 보고 적지 않았다.

### dosirak-order (도시락 주문)
- 메뉴와 닉네임은 공개다. `profiles`는 조회 정책이 `true`지만 컬럼 권한으로 `phone`, `address`를 막아서 공개되는 것은 닉네임과 사진뿐이다. 그래서 `needs_review`다.
- 서버 코드는 네 방식으로 보호한다: 래퍼 `withAuth`, 크론 비밀값, 다른 파일에 있는 HMAC 검증 함수, `/api/admin` 전체에 걸린 `middleware.ts`.
- 까다로운 점: `select *`는 권한 오류가 나지만 공개 컬럼만 고르면 읽힌다. 관리자 메뉴 API 파일 안에는 확인 코드가 없다.
- 판단: 크론의 `Authorization: Bearer <비밀값>` 비교는 로그인도 서명도 아니지만, 비밀값이 비어 있을 때도 막고 호출자를 실제로 제한하므로 효과 있는 확인으로 봤다.

### habit-loop (습관 기록, `src/app` 구조)
- 첫 마이그레이션은 모두 열려 있지만 다음 파일이 DO 블록으로 RLS를 켜고, 예전 정책을 지우거나 `alter policy`로 바꾼다. 최종 상태는 소유자만 접근한다. 기대 결과는 없다.
- 까다로운 점: `is_admin` 컬럼으로 관리자 조회를 허용하지만, 추가·수정 권한을 회수하고 `display_name`, `timezone`만 다시 허용해서 스스로 관리자가 될 수 없다. 서버 액션은 `authedAction` 래퍼가 로그인을 확인한다. 클라이언트 파일의 대체 키는 publishable 키다.
- 판단: 정해진 관리자의 조회는 의도된 접근으로 보고 적지 않았다.
