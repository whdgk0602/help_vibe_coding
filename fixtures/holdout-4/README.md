# 홀드아웃 예제 10개

취약 5개(`vulnerable/`), 안전 5개(`safe/`). 정답은 각 폴더의 `expected.json`이며, `SPEC.md` 5장과 6장만 보고 정했다.
"안전" 예제에도 의도적으로 공개한 테이블의 `rls/read` `needs_review`는 들어 있다. 기획서가 "민감 정보가 없는 테이블을 타인이 읽음"과 "소유자를 모름"을 확인 필요로 정했기 때문이다.

## 만든 조건

- 읽은 파일은 이 폴더의 `SPEC.md` 하나다. 5, 6, 8장만 읽으라는 지시였지만 파일을 통째로 출력해 다른 장도 보았다. 점검기 코드, 기존 예제, 테스트, git 기록, 메모리 파일은 열지 않았다.
- 시작할 때 환경이 자동으로 보여 준 것: 작업 폴더 경로, 브랜치 이름(`feat/next-checks`)과 최근 커밋 제목 5개("extend access checks", "skip conditions already met", "add development examples", "record access check decisions", "plan next access check"), 메모리 목록 두 줄(배포 상태, 커밋 이름 규칙). 점검기의 동작 방식이나 기존 예제 내용은 없었고, 문제를 고르는 데 쓰지 않았다.
- SQL은 실행하지 못하고 눈으로만 검토했다. JSON 문법과 `expected.json`이 가리키는 파일/테이블의 존재만 기계로 확인했다.
- 키는 `{{SB_SECRET}}` 같은 자리표시자다. `.env.local`은 10개 모두 있다.

## 취약

### haru-clinic (병원 예약, 한국어)
- `patients` 읽기, `appointments` 읽기/수정: 직원 정책이 `user_metadata.role`을 믿는다. 이 값은 회원이 `auth.updateUser`로 직접 바꿀 수 있어 누구나 직원이 된다. 전화번호와 생년월일이 있어 재현됨.
- `clinic_notices`는 의도된 공지라 확인 필요. `app/api/reminders/route.ts`는 관리자 클라이언트로 예약자 전화번호를 돌려주고 문자를 보내는데 로그인 확인이 없다.
- 까다로운 점: 평범한 회원 B로는 막힌다. `user_metadata`를 바꾼 B로 시도해야 재현된다. `middleware.ts`가 있지만 matcher가 `/api`를 포함하지 않는다.

### tandem-crm (팀 고객 관리, 영어)
- `contacts` 읽기/수정: `m.workspace_id = workspace_id`에서 오른쪽 이름이 바깥 테이블이 아니라 `m`의 컬럼으로 해석되어 항상 참이다. 아무 워크스페이스에나 속한 회원이면 전체 연락처를 읽고 고친다.
- `workspace_invites` 읽기: 초대 이메일과 토큰을 비회원도 전부 읽는다. "앱이 토큰으로 거른다"는 주석은 보호가 아니다.
- `src/lib/supabase.ts`: 관리자 키가 공개 클라이언트와 같은 파일에 기본값으로 적혀 있고, `contact-table.tsx`("use client") → `use-contacts.ts` → `supabase.ts`로 브라우저에 들어간다.
- 까다로운 점: B가 다른 워크스페이스의 멤버여야 재현된다(워크스페이스를 만들면 트리거가 넣어 준다). `use-contacts.ts`에는 "use client"가 없다. `acceptInvite`는 로그인을 확인하므로 정상이다.

### dongne-market (중고 거래, 한국어)
- `trade_requests` 읽기/수정/추가: 처음에는 정책이 올바르지만, 3번째 마이그레이션이 새 테이블로 옮기고 이름을 바꾸면서 RLS와 정책이 사라졌다. 구매자 전화번호와 주소가 있다.
- `reviews` 추가: 로그인 여부만 확인해 다른 사람의 `reviewer_id`로 후기를 쓸 수 있다. `profiles`, `listings`, `reviews` 읽기는 공개 의도로 보여 확인 필요.
- `app/actions/listing.ts`: `bumpListing`이 `getUser()`를 부르지만 결과를 로그에만 쓰고 관리자 키로 수정한다. 같은 파일의 `createListing`은 정상이다.
- 까다로운 점: 최종 상태를 봐야 하고, `getUser` 호출이 있다는 것만으로는 보호가 아니다. 마이그레이션 안에 `BEGIN/COMMIT`이 있다.

### pennywise (청구서, 영어)
- `subscriptions` 읽기/수정/추가: "Service role" 정책에 `TO service_role`이 없어 모두에게 적용된다. `billing_email`이 있어 읽기도 재현됨.
- `.env.local`: service_role 키가 `NEXT_PUBLIC_` 변수에 있다. `scripts/backfill-plans.mjs`: 로컬 스크립트에 관리자 키가 적혀 있다(서버 전용이라 확인 필요).
- `pages/api/webhooks/stripe.ts`: 서명 헤더가 있는지만 보고 검증하지 않는다.
- 까다로운 점: `user_id`가 UNIQUE라 A의 행이 이미 있으면 A 명의 추가가 중복 오류로 끝난다. 구독 행이 없는 회원 명의로는 실제로 추가된다. 가입 트리거가 `profiles`를 자동으로 만든다. `profiles`와 `invoices`는 정상이다.

### baeum-class (수업과 과제, 한국어)
- `lessons` 수정: `is_teacher(author_id)`는 요청한 사람이 아니라 글쓴이가 선생님인지 본다. 선생님이 쓴 자료를 아무 회원이나 고칠 수 있다. 읽기는 공개 의도로 보여 확인 필요.
- `submissions` 읽기: 수정 마이그레이션이 틀린 이름의 정책을 지워(`IF EXISTS`라 조용히 넘어감) 넓은 정책이 남았다. `student_email`이 노출된다.
- `guardians` 읽기/수정/추가: 정책은 만들었지만 RLS를 켜지 않았다.
- `app/teacher/import/page.tsx`: 서버 페이지에 적힌 관리자 키가 props로 클라이언트 컴포넌트에 전달된다. 그래서 `hardcoded`가 아니라 `exposed`다.
- 까다로운 점: `lessons`는 A가 `teachers`에 있어야 재현된다. 키 전달은 import 관계만으로는 보이지 않는다. `gradeSubmission`은 같은 파일의 함수로 로그인과 선생님 여부를 확인한다.

## 안전

### maru-blog (공개 블로그, 한국어)
- `categories`, `posts`, `comments`는 공개 콘텐츠라 확인 필요. 임시 저장 글은 글쓴이만 본다.
- 브라우저 코드에 적힌 키는 publishable 키라 문제가 아니다. 서버 액션은 모두 `requireUser()`를 거친다.
- 까다로운 점: 로그인 콜백 라우트는 로그인 전에 호출되는 것이 정상이고 데이터를 바꾸지 않는다. 발행 글에는 `published_at`이 필요한 CHECK가 있다.

### orbit-metrics (사용량 분석, 영어)
- `plans`만 공개 요금표라 확인 필요. `using (true)` 정책 두 개는 `TO service_role`이라 회원에게 적용되지 않는다.
- Stripe 웹훅은 다른 파일의 함수에서 `constructEvent`로 검증한다. 크론은 비밀값을 상수 시간으로 비교하고, 비밀값이 없으면 거부한다. `/api/events`는 `getClaims()`로 확인한다.
- 까다로운 점: pennywise와 정책 이름이 비슷하지만 결과는 반대다. 가입 트리거가 `accounts`를 자동으로 만든다.

### saerom-hr (사내 인사, 한국어)
- `company_holidays`만 확인 필요(로그인한 모두가 읽는 공휴일). 직원과 휴가는 본인과 같은 회사 인사 담당자만 볼 수 있다.
- `payslips`는 `using (true)` 허용 정책이 있지만 restrictive 정책이 함께 적용되어 본인 것만 보인다.
- 직원 초대는 `withHrAdmin` 래퍼, 공휴일 수정은 `middleware.ts`가 보호한다. 운영자 여부는 회원이 바꿀 수 없는 `app_metadata`로 본다.
- 까다로운 점: 공휴일 라우트 파일만 보면 무방비처럼 보인다. 정책 함수는 `private` 스키마에 있다.

### trailmates (등산 모임, 영어)
- `profiles`, `hikes`는 의도된 공개라 확인 필요. 전화번호는 처음에 공개 테이블에 있었지만 마지막 마이그레이션에서 본인만 보는 `private_contacts`로 옮기고 컬럼을 지웠다.
- 신청은 본인과 모임장, 메시지는 대화 참여자만 읽는다. `GET /api/hikes`는 공개 목록 조회뿐이고, `joinHike`는 로그인을 확인한다.
- 까다로운 점: 첫 마이그레이션만 보면 취약하다. `profiles` 수정은 컬럼 단위 권한으로 제한된다.

### gyul-farm (농산물 쇼핑몰, 한국어)
- `products`, `product_reviews`는 공개라 확인 필요. 주문은 회원이 조회만 하고 생성과 변경은 서버만 한다. 후기는 본인 명의이면서 결제한 상품일 때만 쓸 수 있다.
- 결제 웹훅은 원문과 시각을 HMAC으로 검증한다. 주문 액션은 로그인을 확인하고 가격을 서버에서 다시 계산한다.
- 까다로운 점: RLS를 `DO` 반복문으로 켠다. `order_items`에는 소유자 컬럼이 없다. 웹훅 검증 실패는 401 반환으로 처리한다.

## 확신이 덜한 정답

1. **baeum-class의 키 전달**: 6.2의 import 규칙이 아니라 props로 새는 경우다. "키가 브라우저 코드에 도달한다"는 정의에 따라 `exposed`로 했다. `hardcoded`만 보고하면 위험을 낮춰 본 것이다.
2. **pennywise의 추가**: UNIQUE 때문에 특정 테스트 데이터에서는 오류가 난다. 실제 공격은 가능하므로 `reproduced`로 했다.
3. **tandem-crm의 `contacts`**: 같은 팀의 공유는 의도된 것이지만, 다른 팀에서도 되므로 `reproduced`로 했다.
4. **saerom-hr의 인사 담당자, trailmates의 모임장과 대화 상대**: 다른 사람의 행을 읽거나 고치지만 의도된 역할이라 정답에 넣지 않았다. 공격자 B를 그 역할로 만들고 취약하다고 하면 오탐으로 본다.
5. **orbit-metrics의 크론**: 로그인이나 웹훅 서명은 아니지만 유효한 호출자 확인이라 문제로 보지 않았다.
6. **maru-blog와 trailmates의 공개 상태 행**: `published`, `public`은 공유 의도가 있는 상태라 `needs_review`로 했다.
