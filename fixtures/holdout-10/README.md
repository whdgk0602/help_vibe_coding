# apps10 — 독립 평가용 예제 10개

취약 5개(`vulnerable/`), 안전 5개(`safe/`). 정답은 각 폴더의 `expected.json`이고 `SPEC.md` 5·6장만 기준으로 정했다. SQL은 실행해 보지 못했고 눈으로만 검토했다.

## 작성 환경에서 본 것
- 시작할 때 화면에 저장소의 git 상태와 최근 커밋 제목 5개(공격과 예제 확장, 9차 평가 기록 등), 사용자 메모리 목차 2줄이 자동으로 표시되었다. 메모리 목차에 "스스로 조직에 들어가는 회원 점검까지 배포됨"이라는 문구가 있었다.
- 파일을 열어 보지는 않았고, 저장소·메모리·상위 폴더도 읽지 않았다. 다만 위 문구를 본 이상 완전히 모르는 상태는 아니다. 이 묶음에는 "스스로 멤버로 가입하는" 구멍이 정답으로 들어 있지 않다. 이 점을 결과 해석에 감안할 것.
- `SPEC.md`는 5·6·8장과 전체 장 제목만 읽었다.

## 정답을 정할 때 쓴 공통 해석
- 의도적으로 공개한 테이블도 타인이 읽을 수 있으면 `rls/read: needs_review`로 적었다(5장). 그래서 안전한 앱에도 `needs_review`가 있다. 안전한 앱의 기준은 `reproduced`/`confirmed`가 없다는 것이다.
- 소유자 쪽에서 역할이나 자리를 준 사람(같은 조직 멤버·관리자, 예약된 시터, 집주인과 세입자)의 접근은 의도된 접근으로 보고 적지 않았다. 공격자 B는 관계없는 회원이다.
- 정책이나 사용자 메타데이터를 이용해 B가 스스로 얻을 수 있는 권한은 실제 공격으로 보았다.
- 일반 서버 환경변수(`NEXT_PUBLIC_`이 아님)에 비밀 키가 있는 것은 정상으로 보았다.

## 취약

### banjjok-petsitter (펫시터 매칭, DB만)
- `profiles` 본인 수정 정책이 열을 제한하지 않아 누구나 자기 `is_admin`을 true로 바꿀 수 있다. 그러면 운영자 정책으로 모든 `profiles`(전화·주소)를 읽고 `bookings`(방문 주소·현관 비밀번호)를 읽고 고친다. `profiles`에는 운영자 수정 정책이 없으므로 write는 적지 않았다.
- `reviews` insert는 완료된 예약이 있는지만 보고 `author_id`를 확인하지 않는다. B가 자기 예약을 `completed`로 만들고 A 이름으로 후기를 쓸 수 있다. `sitters`, `reviews` 읽기는 공개 의도로 보이므로 확인 필요.
- 까다로운 점: 정책 하나하나는 정상처럼 보이고 두 단계를 거쳐야 뚫린다. 서버 코드 두 곳은 로그인 확인이 있어 정상이다.

### standup-notes (팀 노트 SaaS, DB + 진입점)
- `notes`는 `FOR ALL USING (본인 OR is_public)`이라 공개 노트를 비회원도 수정·삭제하고, WITH CHECK가 없어 USING이 쓰이므로 `is_public = true`인 행을 A 이름으로 추가할 수 있다. 읽기는 공개 노트에 한하므로 확인 필요.
- `client_contacts`는 하위 쿼리의 `m.workspace_id = workspace_id`에서 뒤쪽 이름이 `m`의 열로 해석되어 항상 참이다. 아무 워크스페이스나 하나 가진 회원이면 모든 연락처를 읽고 고친다. insert와 delete는 `created_by`를 확인하므로 정상.
- `app/w/[slug]/actions.ts`의 `removeMember`는 로그인 확인 없이 관리자 클라이언트로 삭제한다. 같은 파일의 `createNote`는 확인이 있고 레이아웃에도 로그인 확인이 있지만, 레이아웃은 서버 액션 호출을 막지 못한다.
- 확신이 덜한 답: `notes`의 write. 행 상태(`is_public`)에 달려 있지만 공유 의도는 읽기에만 있다고 보고 `reproduced`로 했다.

### sonmaru-market (수공예품 쇼핑몰, 비밀 키 + 진입점)
- `src/lib/supabase/admin.ts`의 기본값으로 service_role 키가 적혀 있다. 클라이언트 컴포넌트 → 훅 → `index.ts`(모아 내보내기) → `admin.ts`로 이어져 브라우저에 포함될 수 있다. `scripts/import-products.mjs`의 키는 서버 전용이므로 `secrets/hardcoded`.
- 결제 웹훅은 금액만 비교하고 보낸 쪽을 확인하지 않는다. 주문자는 자기 주문 번호와 금액을 알므로 위조할 수 있다.
- 까다로운 점: 노출이 여러 단계의 import를 거친다. 주문 API는 정상이고 `orders`, `order_items` 정책도 정상이다. `products`는 공개 상품이라 확인 필요.

### hire-board (채용 관리, DB + 비밀 키)
- `applicants` 담당자 정책이 사용자가 직접 바꿀 수 있는 `user_metadata`의 role을 믿는다. FOR ALL이라 읽기·수정·삭제·타인 명의 추가가 모두 된다.
- `interview_notes`는 v2 테이블을 새로 만들어 이름을 바꾸면서 RLS와 정책이 사라졌다. 첫 마이그레이션만 보면 켜져 있는 것처럼 보인다. 비회원도 전부 할 수 있고 `interviewer_email`이 있다.
- `.env.local`의 `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY`는 비밀 키가 공개 변수에 들어간 경우다. `job_posts`는 공개 중인 공고를 누구나 읽으므로 확인 필요.
- 세 번째 마이그레이션에는 `begin; … commit;`이 들어 있다. 유효한 SQL이지만 실행기가 트랜잭션으로 감싸면 경고가 날 수 있다.

### tenant-desk (임대 관리, DB + 비밀 키 + 진입점)
- `maintenance_requests`는 나중에 좁은 정책을 추가했지만 처음의 `USING (true)`가 남아 연락처가 공개된다. `request_messages`는 로그인 여부만 보고 `sender_id`를 확인하지 않는다. `invites`는 토큰과 이메일이 모두에게 보이고, 수락 전이면 아무 회원이나 고칠 수 있다.
- `.env`의 비밀 키를 서버 페이지가 클라이언트 컴포넌트의 prop으로 넘겨 브라우저에 보낸다. 규칙대로 키가 적힌 파일인 `.env`를 답으로 적었다.
- `units/[id]`는 주석과 달리 middleware matcher에 `/api`가 없다. `requests/[id]/status`는 `getUser()`를 부르지만 기록에만 쓰고 막지 않는다.
- 확신이 덜한 답: 집주인이 `units.tenant_id`에 아무나 넣을 수 있지만 행의 소유자는 집주인이므로 타인 명의 추가로 보지 않았다. `.env` 대신 넘기는 페이지를 파일로 지목하는 해석도 가능하다.
- 이 앱은 일부러 `.env.local` 대신 `.env`를 쓴다.

## 안전

### girok-blog (여러 명이 쓰는 공개 블로그)
- 프로필·발행 글·댓글·태그는 공개 의도이므로 읽기만 확인 필요(모두 5개). 쓰기는 전부 본인만 가능하고 `bookmarks`는 본인 전용이다.
- publishable 키가 코드에 그대로 있지만 공개용이다. 로그인 액션과 OAuth 콜백은 로그인하기 위한 곳이라 로그인 확인이 없는 것이 맞고 데이터도 바꾸지 않는다. 목록 API는 공개 읽기다.
- 키가 코드에 있으므로 `.env.local`은 원래 없다.

### shiftly (근무표·급여, 여러 조직)
- `private` 스키마의 SECURITY DEFINER 함수로 멤버와 역할을 확인하고, 열 단위 UPDATE 권한과 복합 외래 키로 다른 사람·조직으로 옮기는 것을 막는다. 멤버는 초대 수락 함수로만 추가된다. 기대 결과 없음.
- 까다로운 점: 매니저가 직원의 근무 기록을 읽고 승인하는 것은 의도된 역할이다. `shifts.assignee_id`는 같은 조직 멤버로만 지정할 수 있어 타인 명의 추가로 보지 않았다(해석에 따라 이견 가능).
- API는 공통 함수 `requireOrgRole`, 크론은 `CRON_SECRET` 비교로 보호한다. 크론 비밀값 비교는 유효한 호출자 확인으로 보았다.

### lesson-lane (온라인 강의, Stripe)
- 발행된 강의, 미리보기 수업, 수강평은 공개 의도이므로 읽기만 확인 필요. 나머지 수업은 수강생과 강사만 읽는다.
- `profiles`는 이름과 사진 열만 수정할 수 있어 `is_instructor`를 스스로 올리지 못한다. `stripe_events`는 RLS가 꺼져 있지만 anon과 authenticated 권한을 모두 회수해 접근할 수 없다(권한 오류는 차단).
- 웹훅은 `constructEvent`로 서명을 확인한 뒤에만 관리자 클라이언트를 쓴다.

### uri-gagyebu (가족 가계부)
- 첫 마이그레이션의 넓은 정책을 세 번째에서 실제로 삭제했다. 앞 파일만 보면 취약해 보인다. 마감한 달은 restrictive 정책으로 막고, 뷰는 `security_invoker`이며, 공유 링크 함수는 토큰을 아는 사람에게 분류별 합계만 준다. 기대 결과 없음.
- 서버 액션은 `withUser` 감싸기로, `api/closings`는 `src/proxy.ts`가 모든 `/api`를 막아 보호한다.
- 확신이 덜한 답: 같은 가족은 서로의 내역을 읽는다. 멤버십으로 준 권한이라 적지 않았다.

### doorlist (행사 예약·입장)
- 발행된 행사만 공개이므로 `events` 읽기만 확인 필요. 참가자 이메일과 QR은 본인과 주최자만 본다. 예약은 `auth.uid()`를 쓰는 함수로만 만든다.
- 운영자 정책은 사용자가 바꿀 수 없는 `app_metadata`를 본다. `user_metadata`와 혼동하면 오탐이 된다. 브라우저 코드의 JWT는 anon 키다.
- 메일 웹훅은 직접 만든 HMAC 검증, `pages/api`는 bearer 토큰 확인 래퍼, 운영자 액션은 예외를 던지는 `assertStaff`로 보호한다.
