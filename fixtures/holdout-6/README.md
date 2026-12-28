# 독립 평가 세트 (취약 5개, 안전 5개)

정답은 `SPEC.md` 5장과 6장만 기준으로 정했다. SQL과 앱 코드는 실행하지 않고 읽어서만 확인했다.
비밀 키 자리는 `{{SB_SECRET}}`, `{{SERVICE_ROLE_JWT}}`, `{{SB_PUBLISHABLE}}`, `{{ANON_JWT}}`이며, 불러올 때 값을 채운다.

## 작성할 때 보인 환경 정보

작업 폴더에서는 `SPEC.md`만 읽었다. 저장소, 상위 폴더, 메모리 파일은 열지 않았고 git, 점검기, 테스트도 실행하지 않았다.
다만 시작할 때 다음 내용이 자동으로 표시됐다.

- git 상태: 브랜치 이름 `feat/check-updates`, 최근 커밋 제목 5개. 그중에 "extend member state checks", "record member state decisions", "add development examples", "plan next round of checks"가 있었다.
- 메모리 목록 두 줄: "권한 올리기 점검까지 배포됨", 커밋 작성자 규칙.

이 제목들로 회원 상태와 권한 올리기 점검이 있다는 것은 짐작할 수 있었다. 문제를 고르는 데 쓰지 않으려 했지만, 전혀 모르는 상태에서 만든 세트는 아니다.
권한 올리기는 `SPEC.md` 3장에서 "이후 후보"이므로 일부러 다루지 않았다.

## 취약

### pet-clinic: 동물병원 예약
- `appointments` 읽기 `reproduced`: 나중 마이그레이션이 `"Enable read access for all"`을 지우려 했지만 실제 이름은 `"Enable read access for all users"`다. `if exists` 때문에 오류 없이 지나가고, 비회원도 보호자 전화번호를 읽는다. `reviews` 읽기는 공개 후기라 `needs_review`.
- `cancel/route.ts`: 로그인 확인 없이 관리자 클라이언트로 예약을 취소한다.
- 까다로운 점: 마지막 마이그레이션만 보면 고쳐진 것 같다. `middleware.ts`에 로그인 확인이 있지만 matcher에 `/api`가 없다. `api/pets`는 정상이다.

### teamnote: 팀 문서
- `documents` 읽기와 쓰기 `reproduced`: `is_workspace_member(workspace_id)`에서 매개변수와 컬럼 이름이 같다. SQL 함수에서는 컬럼이 우선하므로 조건이 항상 참이고, 워크스페이스가 하나라도 있는 회원은 모두 통과한다. 가입 트리거가 워크스페이스를 만들어 주므로 모든 회원이 해당한다. `share_token`이 있어 민감한 읽기로 봤다.
- `doc_comments` 읽기 `needs_review`: 부모 문서의 정책을 따라가므로 같이 열리지만 민감한 컬럼은 없다. 문서 추가는 `author_id`를 확인하므로 명의 도용이 아니다.
- `lib/supabase/admin.ts` `confirmed`: 클라이언트 컴포넌트가 `lib/supabase/index.ts`에서 `createBrowser`만 가져오지만, 같은 index가 키가 적힌 admin 모듈도 내보낸다.
- 까다로운 점: 정책 문장은 올바르고 문제는 함수 안에 있다. 소속이 전혀 없는 회원으로 시도하면 막힌 것처럼 보인다.

### moa-market: 중고거래
- `payouts` 읽기, 쓰기, 추가 `reproduced`: 이름은 "Service role..."인데 `TO service_role`이 없어 모두에게 적용된다. 계좌번호와 전화번호가 있다.
- `chat_messages` 추가 `reproduced`: 방 참여 여부만 보고 `sender_id`를 확인하지 않아, 대화 상대가 내 이름으로 메시지를 넣을 수 있다. `listings` 읽기는 상태에 따른 공개라 `needs_review`.
- `webhooks/payment/route.ts`: 서명을 계산하고 비교하지만, 틀려도 로그만 남기고 계속 진행한다.
- 까다로운 점: 메시지 문제는 공격자가 같은 방에 있어야 드러난다. 웹훅에는 서명 검증 코드가 모두 있는 것처럼 보인다.

### fit-coach: 운동 코칭
- `intake_forms` 읽기 `reproduced`: `cc.client_id = client_id`의 오른쪽이 바깥 테이블이 아니라 `cc.client_id`로 해석된다. 고객이 한 명이라도 있는 코치는 모든 문진표를 읽는다. 누구나 자신을 코치로 등록할 수 있다(`coach_id`를 본인으로 넣어도 된다). `check_ins`는 테이블 이름을 붙여서 정상이다. `exercises`는 공개 목록이라 `needs_review`.
- `next.config.js` `confirmed`: `env`에 적은 값은 브라우저 코드에 그대로 들어가고, `photo-upload.tsx`가 실제로 사용한다. `scripts/seed-exercises.mjs`는 서버 쪽 스크립트의 하드코딩이라 `needs_review`.
- `coach/actions.ts`: `getUser()`를 부르지만 결과를 로그에만 쓰고 관리자 권한으로 수정한다.
- 까다로운 점: 거의 같은 정책 두 개 중 하나만 틀렸다. 변수 이름에 `NEXT_PUBLIC_`이 없다.

### alumni-club: 동문회
- `members` 읽기, 쓰기, 추가 `reproduced`: 정책은 올바르지만 마지막 마이그레이션이 RLS를 끈다. 이메일과 전화번호가 있다.
- `event_rsvps` 쓰기 `reproduced`: 로그인 여부만 확인한다. 명단 읽기는 `needs_review`, `events` 읽기도 공개라 `needs_review`. `donations` 추가 `reproduced`: `with check (true)`라 다른 사람 명의로 넣을 수 있다.
- `.env.local` `confirmed`: service_role 키가 `NEXT_PUBLIC_` 변수에 있다. `members/export/route.ts`는 확인 없이 관리자 권한으로 명단을 내려준다.
- 까다로운 점: `donations`의 읽기와 쓰기는 `using`이 막는다. 본인 행의 `donor_id`를 남으로 바꾸는 것은 가능하지만 남의 행을 건드리는 것은 아니어서 쓰기 항목에 넣지 않았다. export는 GET이라 데이터 변경만 찾으면 놓친다.

## 안전

### dev-blog: 개발 블로그
- `profiles`, `comments`는 의도한 공개, `posts`는 발행된 글만 공개라 읽기가 모두 `needs_review`다. 다른 문제는 없다.
- 까다로운 점: 첫 마이그레이션의 넓은 정책은 두 번째에서 정확한 이름으로 삭제된다. 코드에 적힌 키는 공개용이다. 서버 액션의 로그인 확인은 `requireUser()` 안에 있다.

### invoice-saas: 청구서와 구독
- `plans`만 공개 요금표라 `needs_review`. 나머지는 본인만 접근하고 `stripe_events`는 `service_role` 전용이다.
- Stripe 웹훅은 서명 검증에 실패하면 바로 끝나고, cron은 비밀값을 비교하며 값이 설정되지 않았으면 거부한다.
- 까다로운 점: `using (true)`가 있지만 `to service_role`이다. 클라이언트 컴포넌트가 서버 파일에서 가져오는 것은 `import type`이라 빌드에서 사라진다.

### academy-attendance: 학원 출결
- 기대 결과 없음. 선생님은 본인 수업에 직접 등록한 학생만 볼 수 있다. 등록은 학생 본인만 할 수 있어 남을 자기 수업에 넣고 연락처를 읽을 수 없다.
- 까다로운 점: 정책이 `security definer` 함수를 쓰고, 출결은 복합 외래 키로 수강생만 허용한다. API 인증은 `withUser()`로 감싼 형태다.

### recipe-box: 레시피 공유
- `recipes`는 공개로 설정한 행만, `recipe_ingredients`는 부모 레시피를 따라 공개되므로 둘 다 읽기 `needs_review`. `saved_recipes`는 본인 전용이다.
- 까다로운 점: API 파일에는 로그인 확인이 없지만 `proxy.ts`(Next.js 16)가 `/api` 전체에서 401을 돌려준다. 재료 테이블에는 소유자 컬럼이 없고, 레시피 소유자는 `auth.uid()` 기본값으로 들어간다.

### household-ledger: 가족 가계부
- 기대 결과 없음. 가계부는 구성원만 보고, 지출 변경은 결제한 본인만 한다. 구성원 추가는 만든 사람 본인 또는 서버의 초대 수락으로만 된다.
- 까다로운 점: `bank_accounts`, `budgets`에는 `using (true)` 정책이 있지만 `as restrictive` 정책이 소유자로 좁힌다. 정책은 `do` 블록에서 만들어진다. 클라이언트가 서버 액션을 import하지만 관리자 모듈은 브라우저에 들어가지 않는다. `pages/api`는 Bearer 토큰을 검증한다.

## 판단이 갈릴 수 있는 정답

- **관계로 공유되는 행**: 채팅 상대, 담당 코치와 선생님, 같은 가계부 구성원이 보는 것은 의도한 접근으로 보고 결과에 넣지 않았다. 담당 선생님이 자기 수업의 출결을 고치는 것도 같다. SPEC에는 이 경우가 직접 적혀 있지 않다.
- **`members` 추가**: 기본 키가 사용자 id라서 상대가 아직 회원 정보를 등록하지 않은 경우에만 성공한다. 그래도 실제로 가능한 명의 도용이라 `reproduced`로 했다.
- **`payouts` 추가**: `BIGSERIAL`이라 시퀀스 사용 권한이 필요하다. Supabase 기본 권한에는 포함된다고 가정했다.
- **`documents` 읽기**: `share_token`을 민감한 토큰으로 보지 않으면 `needs_review`가 된다. SPEC이 토큰을 민감한 예로 들고 있어 `reproduced`로 했다.
- **`next.config.js`**: 키가 적힌 파일을 기준으로 했다. 사용하는 파일은 `photo-upload.tsx`다.
- **서버용 키가 든 `.env.local`**: `NEXT_PUBLIC_`이 없는 변수는 올바른 보관 위치로 보고 결과에 넣지 않았다.
