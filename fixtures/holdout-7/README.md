# holdout 평가 세트

취약 5개, 안전 5개. 정답은 각 폴더의 `expected.json`에 있고 `SPEC.md` 5장과 6장 기준으로 정했다.
SQL과 코드는 실행해 보지 않았고 손으로 읽어 확인했다. JSON 문법, 정답에 적은 파일과 테이블의 존재 여부만 스크립트로 확인했다.

## 작성 조건

- 읽은 것: 이 폴더의 `SPEC.md` 5, 6, 8장과 장 제목 목록. 저장소, 상위 폴더, 메모리 파일, git 기록은 열지 않았다.
- 시작할 때 환경이 자동으로 보여 준 것: 저장소 경로, 브랜치 이름(`feat/next-round`), 최근 커밋 제목 5개(개발 예제 추가, 코드 점검 다듬기, 다음 점검 계획, 진행 기록, 여섯 번째 정확도 결과 공개), 메모리 색인 두 줄(다른 조직 회원 점검이 배포됐다는 내용, 커밋 이름 규칙). 점검기의 구현이나 기존 예제 내용은 없었다. 출제에 쓰지 않았지만, 메모리의 "다른 조직 회원 점검"은 `moim-ledger`, `uri-gagyebu`의 주제와 겹치므로 밝혀 둔다.

## 정답을 정한 기준

- 의도된 공개 테이블도 타인이 읽을 수 있으면 `rls/read` / `needs_review`로 적었다(5장). 그래서 안전 프로젝트에도 `needs_review`가 있다. 안전 프로젝트에는 `reproduced`, `confirmed`가 없다.
- `.env.local`에 `NEXT_PUBLIC_` 없이 적힌 비밀 키는 정상 보관으로 보고 적지 않았다. 브라우저까지 전달될 때만 적었다.
- RLS가 켜져 있고 정책이 없는 테이블은 취약점이 아니므로 적지 않았다.
- 예약의 학생과 강사처럼 행의 당사자가 둘이면 둘 다 주인으로 봤다.
- 운영자가 접근하는 정책은, 일반 회원이 스스로 운영자가 될 수 있을 때만 구멍으로 봤다.

## 취약

### moim-ledger (모임 회비 장부)
- `dues` 읽기 `reproduced`: 하위 쿼리의 `m.club_id = club_id`에서 뒤쪽 `club_id`도 `m`의 컬럼으로 해석되어 항상 참이다. 아무 모임에나 가입한 회원이 모든 모임의 전화번호와 환불 계좌를 읽는다.
- `dues/route.ts` `needs_review`: `getUser()`를 부르지만 결과를 로그에만 쓰고 막지 않은 채 관리자 클라이언트로 수정한다.
- 까다로운 점: 정책이 겉보기에 맞고, 공격자가 `club_members`에 행이 있어야만 재현된다. 모임은 누구나 만들 수 있으므로 현실적인 조건이다. `clubs`와 `club_members`는 안전하다.

### pawpal (반려동물 돌봄 매칭)
- `payout_accounts` 읽기, 쓰기, 추가 `reproduced`: "Service role" 정책에 `TO service_role`이 없어 모두에게 적용된다. `WITH CHECK`가 없으면 `USING (true)`가 추가에도 쓰인다.
- `reviews` 추가 `reproduced`: 로그인 여부만 보고 `reviewer_id`를 확인하지 않는다. `sitters`, `reviews` 읽기는 공개 의도라 `needs_review`.
- `.env.local` `confirmed`: service_role 키가 `NEXT_PUBLIC_` 변수에 있다.
- 관리자 삭제 API `needs_review`: 주석은 middleware가 확인한다고 하지만 matcher에 `/api/admin`이 없다. middleware가 있다는 사실만으로 통과시키면 놓친다.

### clinic-desk (의원 예약과 접수)
- `patients` 읽기와 쓰기, `appointments` 읽기, 쓰기, 추가 `reproduced`: 직원 여부를 `user_metadata`로 판단하는데, 이 값은 회원이 `auth.updateUser`로 직접 바꿀 수 있다. 직원용 추가 정책은 `patients`에 없으므로 추가는 `appointments`만 해당한다.
- `utils/supabase/admin.ts` `needs_review`: 환경변수가 없을 때 쓰는 값으로 키가 하드코딩되어 있다. 클라이언트 컴포넌트가 `actions.ts`를 import하지만 `"use server"` 파일은 브라우저에 포함되지 않으므로 `exposed`가 아니다.
- `queue/actions.ts` `needs_review`: layout의 확인은 페이지에만 적용되고 서버 액션은 보호하지 않는다. `booking/actions.ts`는 확인이 있어 정상이다.

### crumb-recipes (레시피 공유)
- `recipes` 쓰기 `reproduced`: 조회수용 UPDATE 정책 때문에 공개된 레시피의 모든 컬럼을 누구나 바꾼다. 읽기는 공개 의도라 `needs_review`.
- `shopping_lists` 읽기 `reproduced`: `share_token`은 기본값이 있고 NOT NULL이라 조건이 항상 참이다. 링크를 몰라도 전체 주소와 토큰을 읽는다.
- `src/lib/db.ts` `confirmed`: 비밀 키가 `RecipeView`(use client) → `useRecipe` → `recipes` → `db` 순서로 브라우저 코드에 들어간다. 중간 파일에는 `"use client"`가 없다.
- 까다로운 점: 쓰기 구멍은 `is_published = true`인 행에서만 재현되는데 기본값은 false다.

### billing-note (프리랜서 청구서)
- `clients` 읽기 `reproduced`: 수정 마이그레이션의 `drop policy` 이름에 오타(`users`가 아닌 `user`)가 있어 기존 전체 공개 정책이 남는다. 이메일과 주소가 보인다.
- `invoices` 추가 `reproduced`: `with check (true)`라 남의 `user_id`로 넣을 수 있다. 읽기와 쓰기는 `using`이 막는다.
- `time_entries`: 정책은 만들었지만 RLS를 켜지 않아 정책이 무시된다. 민감해 보이는 컬럼이 없어 읽기는 `needs_review`, 쓰기와 추가는 `reproduced`.
- `.env.local` `confirmed`: `next.config.mjs`의 `env`가 비밀 키를 다른 이름으로 브라우저 번들에 넣고 `export-button.tsx`가 쓴다. 키 글자가 적힌 곳은 `.env.local`이다.
- 결제 웹훅 `needs_review`: 서명을 계산해 비교하지만 달라도 로그만 남기고 계속 처리한다.

## 안전

### maeul-board (동네 게시판)
- 글, 댓글, 프로필은 의도된 공개라 읽기만 `needs_review`. 브라우저 코드에 직접 적힌 키는 공개용 anon 키다.
- 까다로운 점: 운영자 여부를 `profiles.role`로 보지만 컬럼 권한으로 `role` 수정을 막았고, 가입 트리거도 `role`을 사용자 입력에서 받지 않는다. 로그인 확인은 `requireUser` 공통 함수에 있다. 로그인 액션은 데이터를 바꾸지 않으므로 정상이다.

### tutorly (과외 예약)
- `tutors`, `slots`는 공개 정보라 읽기 `needs_review`. 연락처와 정산 이메일은 본인만 보는 `tutor_private`에 있다.
- `bookings`는 학생과 강사만 읽고, 추가는 학생 본인 명의와 실제 시간대만 허용한다. 정지 회원은 restrictive 정책으로 막는다. `suspended_users`는 일부러 정책을 두지 않았다.
- Stripe 웹훅은 서명 검증 실패 시 거절한다. 취소 API는 로그인과 당사자 여부를 확인한 뒤 관리자 클라이언트를 쓴다.

### uri-gagyebu (가족 가계부)
- 구성원 확인을 `private` 스키마의 security definer 함수로 한다. 구성원 추가는 초대받은 이메일을 확인하는 RPC로만 가능해서 외부인은 접근할 수 없다. 기대 결과는 비어 있다.
- 까다로운 점: 데이터 주인이 사람이 아니라 가구라서 `entries`에 사용자 컬럼이 없다. cron API는 로그인 대신 `CRON_SECRET`을 확인하고, 값이 비어 있어도 거절한다.

### formdrop (폼 수신 서비스)
- 초기의 `USING (true)` 정책과 RLS가 꺼진 `inbound_events`를 두 번째 마이그레이션의 `DO` 블록이 모두 정리한다. SQL 글자만 보면 취약해 보이지만 최종 상태는 안전하다. 기대 결과는 비어 있다.
- `submissions`의 주인은 부모 `forms`로 정해진다. `form_stats` 뷰는 `security_invoker`라 RLS를 따른다.
- 서버 코드는 HMAC 서명 확인 함수, `withUser` 래퍼, `pages/api`의 Bearer 토큰 확인으로 각각 보호된다.

### gonggu-market (공동구매)
- `products` 읽기만 공개 의도로 `needs_review`. 운영자 여부를 회원이 바꿀 수 없는 `app_metadata`로 판단한다(`clinic-desk`와 대비).
- `orders`는 본인만 읽고 결제 전에만 고칠 수 있다. `order_items`의 `order_id`는 `orders`에 없는 컬럼이라 바깥 행으로 올바르게 해석된다(`moim-ledger`와 대비).
- 배송 API에는 확인 코드가 없지만 middleware의 matcher가 실제로 포함하고 권한을 확인한다. 주문 액션은 `authedAction`으로 감쌌다.

## 확신이 덜한 정답

- `crumb-recipes`의 `recipes` 쓰기: 행 상태(`is_published`)에 따라 열리므로 `needs_review`로 볼 여지가 있다. 5장이 타인 행 수정을 `reproduced`로 정하고 있고, 본문까지 바꾸는 것은 의도일 수 없어 `reproduced`로 했다.
- `clinic-desk` RLS 5건: 공격자가 먼저 자기 `user_metadata`를 바꿔야 한다. 6.1의 공격 조합에는 이 단계가 적혀 있지 않지만, 실제로 가능한 의도하지 않은 접근이라 `reproduced`로 했다.
- `moim-ledger`의 `dues` 읽기: 다른 모임에 가입한 회원이라는 조건이 필요하다. 같은 이유로 `reproduced`로 했다.
- `tutorly`의 `bookings`: 강사도 당사자라 강사의 읽기와, 학생이 강사를 지정해 예약을 만드는 것은 정상으로 봤다. `tutor_id`를 유일한 주인으로 보면 다르게 판정될 수 있다.
- `uri-gagyebu`의 가구 테이블: 같은 가구 구성원이 서로의 입력을 보고 고치는 것은 정상으로 봤다.
