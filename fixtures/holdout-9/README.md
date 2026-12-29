# 최종 평가용(holdout) 예제 10개

`SPEC.md`의 5, 6, 8장만 읽고 만들었다. 점검기 코드, 기존 예제, 시험 결과, 저장소, git 기록은 열어 보지 않았다.

시작할 때 자동으로 보인 것은 다음과 같고 예제 선택에 쓰지 않았다.
- git 상태: 작업 폴더 `E:\사이드프로젝트\project10`, 브랜치 `feat/next-examples`(깨끗함), 최근 커밋 제목 5개. 그중 `feat: extend attacks and examples`처럼 점검기 작업을 가리키는 제목이 있었다.
- 메모리 목록 두 줄: "직접 표시한 비밀 키 점검까지 배포됨"과 커밋 이름 규칙. 메모리 파일 본문은 열지 않았다.

SQL과 앱은 실행하지 않았다. 문장 단위로 읽어 확인했을 뿐이다. 모든 공개 읽기는 명세 5장에 따라 `needs_review`로 적었다. 그래서 안전 예제에도 `needs_review`가 있다.

## vulnerable

### haru-clinic (한의원 예약)
- `reservations` 읽기/수정: 직원 정책이 `user_metadata.role`을 믿는다. 이 값은 `auth.updateUser()`로 본인이 바꿀 수 있어 누구나 직원이 되어 이름, 전화번호, 증상을 읽고 예약을 바꾼다. 추가 정책은 본인 명의만 허용하므로 insert는 없다. `doctors`는 공개 소개라 `needs_review`.
- `lib/supabase/admin.ts`: 환경변수의 기본값으로 비밀 키가 적혀 있다. 서버 전용이라 `needs_review`. `app/admin/reservations/actions.ts`: 관리자 화면 layout만 역할을 확인하고 서버 액션에는 확인이 없다.
- 어려운 점: 평범한 JWT를 가진 회원 B로만 공격하면 막힌 것처럼 보인다. `user_metadata`를 채워야 재현된다.

### pagecraft-ai (AI 랜딩 페이지 생성)
- `subscriptions` 전부, `credit_ledger` 추가: "Service role" 정책에 `TO service_role`이 없어 모두에게 적용된다. 구독에는 `billing_email`이 있어 읽기도 재현됨. `pages`는 발행된 글만 공개라 `needs_review`. `profiles`는 본인만 가능.
- `src/lib/supabase.ts`: 브라우저용과 관리자용 클라이언트가 한 파일에 있고 `PageEditor`(use client) → `credits.ts` → `supabase.ts`로 브라우저에 들어간다. Stripe 웹훅은 서명 헤더가 있는지만 보고 검증하지 않는다.
- 어려운 점: 정책 이름과 주석은 안전해 보인다. 키 파일에는 `use client`가 없고 한 단계 건너 import된다. `api/generate`는 토큰을 실제로 확인하므로 결과에 없어야 한다.

### moa-market (중고 거래)
- `profiles` 읽기: 테이블 전체 SELECT 권한이 남아 있어 `revoke select (phone)`은 효과가 없다. 전화번호가 그대로 읽힌다.
- `items` 수정: 구매자 예약을 위해 판매중인 상품은 누구나 수정할 수 있어 가격과 판매자까지 바뀐다. 읽기는 공개 상품이라 `needs_review`.
- `favorites`: 정책은 있지만 RLS를 켜지 않았다. 읽기는 민감 컬럼이 없어 `needs_review`, 삭제와 타인 명의 추가는 재현됨. `chat_messages`는 정상.
- 어려운 점: 고친 것처럼 보이는 마이그레이션이 있고, 소유자 컬럼이 `auth.users`가 아니라 `profiles`를 참조한다. 상품 수정은 `status`가 `on_sale`인 행에서만 된다.

### deskhive (B2B 고객 관리)
- `customers` 읽기/수정, `workspaces` 읽기: `is_workspace_member(workspace_id)` 안의 `wm.workspace_id = workspace_id`에서 오른쪽도 컬럼으로 해석되어 항상 참이다. 워크스페이스를 하나라도 가진 사람은 전체를 본다. 고객에는 이메일과 전화가 있어 재현됨, 워크스페이스 이름은 `needs_review`.
- `workspace_invites` 읽기: 토큰으로 찾기 위한 `using (true)` 때문에 모든 초대의 이메일과 토큰이 나온다.
- `next.config.mjs`의 `env`는 브라우저 코드에 값으로 치환되고 `export-button.tsx`가 사용한다. 키 글자가 있는 곳은 설정 파일이다. `api/customers/[id]`는 middleware를 믿지만 matcher가 `/api`를 뺀다.
- 어려운 점: 공격자 B가 자기 워크스페이스에 속해 있어야 재현된다. `invites/accept`는 안전하다.

### petsitter-log (펫시터 돌봄일지)
- `sitters` 읽기: 고치는 마이그레이션이 정책 이름을 틀려(`Enable read for all users`) 옛 공개 정책이 남았다. 전화와 집 주소가 보인다.
- `sitter_reviews` 삭제: 로그인한 누구나 지운다. 후기 읽기는 공개라 `needs_review`. `care_reports` 추가: 로그인만 확인해 다른 사람을 작성자로 넣을 수 있다. `pets`는 정상.
- `.env.local`: service_role 키가 `NEXT_PUBLIC_` 변수에 있다. `scripts/seed-sitters.ts`에는 키가 직접 적혀 있다. `api/sitters/verify`는 `getUser()`를 부르지만 결과를 로그에만 쓴다.
- 어려운 점: `drop policy if exists`는 오류 없이 지나간다. `getUser` 호출이 있다는 것만으로는 인증이 아니다.

## safe

### geulbang (글쓰기 커뮤니티)
- 의도적으로 공개한 글, 댓글, 프로필이 있어 읽기 세 건은 `needs_review`. `profiles`의 이메일과 생년월일은 테이블 권한을 회수하고 다른 컬럼만 다시 허용해 읽을 수 없다. 코드에 적힌 키는 공개용 anon 키다.
- 어려운 점: 댓글 추가 정책은 `with check (true)`지만 BEFORE INSERT 트리거가 작성자를 로그인한 사용자로 덮어쓴다. A의 id를 보내도 추가는 성공하고 B 명의로 저장된다. `profiles`에 `select *`를 하면 권한 오류가 나므로 "차단"으로 볼 수도 있지만 공개 컬럼은 읽힌다.

### invoicely (조직별 청구서)
- 조직 구성원만 읽고 쓴다. 함수 인자는 `p_` 접두사로 컬럼과 겹치지 않는다. 구성원 추가 정책이 없어 스스로 들어갈 수 없다. `billing_events`는 정책이 없어 막혀 있다. Stripe 웹훅은 `constructEvent`로 검증한다. 기대 결과 없음.
- 어려운 점: `invoices`에는 사용자 컬럼이 없고 소유자가 조직이다. 구성원끼리의 접근은 의도한 것이다.

### class-note (학원 과제)
- 역할은 사용자가 바꿀 수 없는 `app_metadata`에서 읽는다. 공개 모집 중인 수업만 누구나 볼 수 있어 `courses` 읽기만 `needs_review`. 과제는 본인과 담당 교사만 읽는다.
- 어려운 점: `api/admin/courses/[courseId]`에는 확인 코드가 없지만 `proxy.ts`(Next 16)의 matcher가 그 경로를 덮고 관리자 여부를 확인한다. 채점 API는 `getClaims()`로 확인한다.

### bandi-space (공간 예약)
- `bookings`의 허용 정책은 `true`지만 RESTRICTIVE 정책이 AND로 붙어 본인 행만 남는다. `inquiries`는 비회원이 쓰되 남의 `user_id`는 넣을 수 없고 읽기 정책이 없다. `rooms`는 소유자 없는 공개 정보라 `needs_review`.
- 어려운 점: `USING (true)`만 보면 취약해 보인다. cron은 `CRON_SECRET`, pages API는 `withUser` 래퍼로 보호한다. `lib/withUser.ts`의 관리자 클라이언트는 토큰 확인에 쓰인다.

### splitnest (공동 생활비)
- `private` 스키마의 함수로 내 가구만 고른다. 지출은 낸 사람만 고치고, 초대는 JWT 이메일이 같은 사람만 보고 수락한다. `bank_links`의 토큰은 권한까지 회수했다. 은행 웹훅은 HMAC으로 검증한다. 기대 결과 없음.
- 어려운 점: 같은 가구 구성원이 서로의 지출을 읽는 것은 의도한 공유다. 서버 액션의 로그인 확인은 `authedAction` 안에 있다.

## 판단이 갈릴 수 있는 답

- `haru-clinic` `reservations`: JWT 내용을 바꿔야 재현된다. 실제 Supabase에서 가능한 접근이므로 `reproduced`로 적었다.
- `deskhive` `customers`: B가 남의 워크스페이스에 고객을 추가할 수도 있다. `created_by`는 자기 이름이어야 해서 "다른 사람 명의"가 아니라고 보고 `rls/insert`에 넣지 않았다.
- `moa-market` `items` 수정: 행 상태에 따르지만 가격과 판매자까지 바꿀 수 있어 `reproduced`로 적었다.
- `geulbang` `profiles`: 공개 컬럼만 읽히므로 `needs_review`. `comments`는 글이 발행된 경우에만 보인다.
- `petsitter-log` `scripts/seed-sitters.ts`: 앱에 포함되지 않는 스크립트지만 브라우저로 가지 않는 코드에 적힌 비밀 키라 `secrets/hardcoded`로 보았다.
- `haru-clinic`의 `lib/supabase/admin.ts`와 `.env.local`: `.env.local`의 비공개 변수에 있는 비밀 키는 정상 사용으로 보고 적지 않았다. 다른 프로젝트도 같다.
- `class-note` 교사, `petsitter-log` 보호자, `splitnest` 가구 구성원, `moa-market` 대화 상대의 읽기는 정책이 의도한 당사자 접근이라 적지 않았다.
