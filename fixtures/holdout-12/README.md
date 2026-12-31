# 독립 평가용 예제 10개

SPEC.md의 5, 6, 8장만 기준으로 만들었다. 정답은 "찾기 쉬운가"가 아니라 5, 6장의 판정 기준으로 적었다. SQL과 코드는 실행해 보지 못했고, 눈으로 한 문장씩 검토했다.

## 만들 때 보인 것 (독립성 관련)

- 읽은 파일은 `SPEC.md` 하나다. 점검기 저장소, 상위 폴더, git 기록, 메모리 파일은 열지 않았고 점검기나 테스트도 실행하지 않았다.
- 시작 화면에 저장소의 git 상태가 자동으로 떴다. 브랜치 이름(`eval/twelfth`), 최근 커밋 제목 5개(함수를 통한 공격, 함수를 통해 새는 뷰, 읽기 전용 함수 성능에 관한 내용), 메모리 목록 두 줄(테스트 데이터 배포, 커밋 이름 규칙)이 보였다.
- 이 정보는 출제에 쓰지 않으려 했다. 다만 `gachi-ta`에 SECURITY DEFINER 함수 문제가 하나 있어 커밋 제목과 소재가 겹친다. 실제 앱에서 흔한 사고라 넣었지만, 영향이 전혀 없었다고 증명할 수는 없으므로 완전한 눈가림 평가로 보기는 어렵다.
- 뷰로 새는 취약점은 정답의 테이블 이름을 뷰로 적을지 원본으로 적을지 모호해서 넣지 않았다.

## 취약 5개

### vulnerable/moim-note (모임 모집, 한국어)
- `rsvps` 읽기 `reproduced`: 두 번째 마이그레이션의 `mm.moim_id = moim_id`에서 오른쪽 `moim_id`가 안쪽 테이블로 해석되어 항상 참이다. 아무 모임에나 속한 회원이 모든 모임의 실명과 전화번호를 읽는다.
- `notices` 추가 `reproduced`: 모임장인지만 보고 `author_id`를 확인하지 않아, 자기 모임에 남의 이름으로 공지를 쓸 수 있다. `moims` 읽기는 의도된 공개 목록이라 `needs_review`.
- `app/moims/[id]/actions.ts`: `closeMoim`이 `getUser()`를 부르지만 로그에만 쓰고, 관리자 클라이언트로 변경한다. 같은 파일의 `joinMoim`은 정상이고 middleware는 세션만 갱신한다.
- 어려운 점: 공격자가 모임 하나에 속해 있거나(명단) 모임장이어야(공지) 드러난다.

### vulnerable/pantry-box (밀키트 쇼핑몰, 영어)
- `orders` 읽기, 변경, 추가 모두 `reproduced`: 세 번째 마이그레이션이 `LIKE ... INCLUDING ALL`로 새 테이블을 만들어 바꿔치기했는데, LIKE는 RLS와 정책을 복사하지 않는다. 이름, 전화, 주소가 비회원에게도 열린다. `order_items` 정책은 다시 만들어 정상이다.
- `meal_kits` 읽기는 소유자 없는 공개 상품이라 `needs_review`.
- `.env.production`: 이름은 `NEXT_PUBLIC_SUPABASE_ANON_KEY`인데 값이 service_role JWT다. `.env.local`의 같은 변수는 진짜 anon 키다.
- `src/app/api/webhooks/stripe/route.ts`: 서명 헤더가 없으면 경고만 남기고 계속 진행하며, 있어도 검증하지 않는다. `checkout`은 로그인 확인이 있어 정상.

### vulnerable/maeum-center (심리상담 센터, 한국어)
- `intake_forms` 읽기와 변경 `reproduced`: `is_counselor()`가 `user_metadata.role`을 믿는데, 이 값은 회원이 `auth.updateUser()`로 직접 바꿀 수 있다. 생년월일과 전화번호가 노출된다.
- `appointments` 추가 `reproduced`: 상태가 `requested`인지만 보고 `client_id`를 확인하지 않는다. `counselor_profiles` 읽기는 공개 소개라 `needs_review`.
- `scripts/seed-counselors.mjs`: 서버에서만 쓰는 스크립트에 비밀 키가 적혀 있어 `secrets/hardcoded`. 직원용 서버 액션은 `staff` 테이블을 확인하므로 정상.
- 어려운 점: 정책만 보면 역할 확인처럼 보이고, 공격자의 JWT에 `user_metadata.role`을 넣어야 재현된다.

### vulnerable/snipstash (코드 조각 공유, 영어)
- `snippets` 변경 `reproduced`: 삭제 정책에 괄호가 빠져 `(본인 and 보관됨) or 고정 안 됨`이 된다. 고정하지 않은 공개 글은 비회원도 지운다. 수정(UPDATE)은 정상이고 삭제만 뚫린다.
- `api_tokens` 읽기 `reproduced`: CLI용 조회 정책이 폐기되지 않은 모든 토큰을 비회원에게 연다. 로그인 회원에게는 본인 것만 보인다는 점이 까다롭다.
- `snippets`, `comments` 읽기는 공개 여부에 따르므로 `needs_review`.
- `.env.local`: 변수 이름은 비공개지만 `next.config.js`의 `env`가 값을 번들에 심고, `"use client"`인 `StatsBadge`가 `lib/stats.ts`를 통해 사용한다. 키 글자가 있는 곳은 `.env.local`이다.
- CLI API는 토큰을 조회해 없으면 401이므로 인증이 있는 것으로 보았다.

### vulnerable/gachi-ta (카풀, 한국어)
- `rides` 변경과 추가 `reproduced`: 이용 제한 정책을 `as restrictive` 없이 만들어 기존 정책과 OR로 합쳐진다. 게다가 `banned_users`는 정책이 없어 조회 결과가 늘 비므로, 비회원까지 모든 작업이 가능하다. 읽기는 원래 공개라 `needs_review`.
- `bookings` 변경 `reproduced`: `cancel_booking`이 SECURITY DEFINER인데 호출자를 확인하지 않는다. 테이블 정책만 보면 막혀 있고, 함수를 호출해야 드러난다.
- `lib/supabase.ts`: 환경 변수의 기본값으로 service_role 키가 적혀 있고, 클라이언트 컴포넌트가 `lib/index.ts`를 거쳐 가져온다. 브라우저 노출이 더 정확한 판정이므로 `secrets/hardcoded`는 따로 적지 않았다.
- `remind/route.ts`: 로그인 확인 없이 관리자 클라이언트로 전화번호를 읽고 문자를 보낸다.

## 안전 5개

### safe/golmok-magazine (동네 웹진, 한국어)
- 글, 댓글, 필자 소개가 의도적으로 공개라 세 테이블의 읽기만 `needs_review`. publishable 키가 브라우저 코드에 직접 적혀 있지만 공개용이다.
- 어려운 점: `profiles`는 정책이 `using (true)`이고 이메일과 계좌 컬럼이 있지만, 컬럼 단위 GRANT로 막혀 있어 `reproduced`가 아니다. `select *`는 권한 오류가 나고, 허용된 컬럼만 읽으면 성공한다.

### safe/ledgerlane (청구서 관리, 영어)
- 결과 없음. 조직 구성원만 접근하며 `private.is_org_member`가 `auth.uid()`를 확인한다. `create_organization`은 SECURITY DEFINER지만 본인 것만 만든다. 뷰는 `security_invoker`다.
- Stripe 웹훅은 `constructEvent`로 서명을 검증하고, 서버 액션은 다른 파일의 `requireOrgOwner`가 `redirect`로 막는다.
- 어려운 점: 연락처가 든 `clients`에 사용자 컬럼이 없고 소유 단위가 조직이다.

### safe/banjjak-market (중고 거래, 한국어)
- `listings` 읽기만 `needs_review`(공개 목록, 숨김 제외). 이용 정지 정책은 `as restrictive`라 권한을 좁히기만 한다. `using (true)`가 있어도 접근을 넓히지 않는다.
- 관리자 API는 파일 안에 확인이 없지만 `src/middleware.ts`가 `app_metadata.role`로 막는다. cron은 비밀값을 확인하고, `acceptOffer`는 로그인과 판매자 여부를 확인한다.

### safe/haru-health (건강 일기, 한국어)
- 결과 없음. 첫 마이그레이션의 `using (true)` 정책은 마지막 마이그레이션에서 삭제되고, DO 블록의 동적 SQL로 네 테이블에 RLS와 본인 전용 정책이 적용된다.
- 어려운 점: 최종 상태로 판정해야 한다. 서버 액션은 `withUser(...)`로 감싼 형태다. 공유 페이지는 관리자 클라이언트로 읽지만, `page.tsx`는 6.3의 대상이 아니고 토큰과 만료를 확인한다.

### safe/coursebarn (온라인 강의, 영어)
- `courses`, `lessons` 읽기만 `needs_review`(공개 강의 목록, 미리보기 강의). `submissions`와 `enrollments`는 본인과 담당 강사만 본다.
- `pages/api`를 쓴다. 웹훅은 HMAC과 `timingSafeEqual`로 직접 검증하고, 과제 제출은 `getUser()`로 확인한다.
- 어려운 점: 정책이 세 테이블을 거친다. `where l.id = lesson_id`처럼 테이블 이름 없는 컬럼이 있지만, 안쪽 테이블에 같은 이름이 없어 바깥 행을 뜻하므로 정상이다.

## 확신이 덜한 정답

1. **maeum-center의 `intake_forms`**: 상담사가 남의 신청서를 보는 것 자체는 의도된 기능이다. 누구나 상담사로 행세할 수 있으므로 `reproduced`로 적었지만, 점검기가 이 상황을 재현하지 못하면 놓친 것으로 집계된다.
2. **구성원끼리의 읽기**(moim-note `notices`와 `moim_members`, ledgerlane, coursebarn, banjjak-market `offers`): 관계없는 회원은 막히고 관계자만 읽으므로 의도된 접근으로 보고 적지 않았다. "소유자가 아닌 사람의 읽기"를 글자 그대로 적용하면 `needs_review`라고 볼 여지도 있다.
3. **여러 단계를 거치는 공격**(gachi-ta에서 남의 카풀의 운전자를 자신으로 바꾼 뒤 `bookings`를 읽는 경우): 원인인 `rides` 변경만 적고 `bookings` 읽기는 적지 않았다.
4. **snipstash의 CLI API**: 토큰 테이블이 새고 있어 실제 보호 효과는 약하다. 진입점 자체에는 확인이 있으므로 `entry/no-auth`에 넣지 않았다.
5. **haru-health의 공유 페이지**: 페이지까지 서버 진입점으로 본다면 논쟁이 가능하지만, 6.3의 대상 목록을 따랐다.
6. **gachi-ta의 `cancel_booking`**: 테이블 직접 접근이 아니라 함수 호출로 남의 행이 바뀐다. 5장의 "다른 사람 소유의 행을 수정"에 해당한다고 보았다.
