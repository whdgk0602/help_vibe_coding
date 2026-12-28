# 독립 평가용 예제 (holdout) 10개

> **점검기 작성자는 점검기를 확정하기 전에 이 파일을 읽지 마세요.** 정답과 함정이 적혀 있습니다.

- 판정은 `SPEC.md` 5·6장만 기준으로 했다. 점검기 코드, 기존 예제, 저장소, 메모리 파일은 열지 않았다.
- 시작할 때 환경이 자동으로 보여 준 것: 저장소 경로, 브랜치 이름, 최근 커밋 제목 5개(개발용 예제 추가, 코드 점검 개선, 점검 계획, 진행 기록, 7차 정확도 측정 공개), 메모리 색인 2줄(배포 상태와 커밋 작성자 규칙). 점검기의 동작 방식은 들어 있지 않았고, 문제 선정에 쓰지 않았다.
- SQL과 앱은 **실행해 보지 않았다.** 문장 단위로 읽어 검토했다. 확인한 것은 JSON 파싱, 정답에 적힌 파일의 존재, 자리표시자 이름뿐이다.
- `.env.local`은 10개 프로젝트 모두에 있다.
- "안전" 예제에도 공개 읽기에 대한 `needs_review`가 정답에 있다. 5장이 민감 정보 없는 공개 읽기를 `needs_review`로 정했기 때문이다.

## vulnerable

### ddokddak-vet: 동물병원 예약
- `appointments` 읽기/쓰기/추가: 두 번째 마이그레이션의 "Service role can manage" 정책에 `TO service_role`이 없어 모두에게 열린다. 보호자 전화번호가 있어 읽기도 `reproduced`. `clinics`는 민감 정보 없는 공개 목록이라 `needs_review`.
- 크론 라우트는 호출자 확인 없이 관리자 클라이언트로 문자를 보내고 DB를 바꾼다.
- 까다로운 점: 처음의 소유자 정책은 올바르고, 나중 정책의 이름은 안전해 보인다. `reminder_logs`는 RLS만 켜고 정책이 없는 서버 전용 테이블이라 취약점이 아니다.

### crewledger: 팀 경비 관리
- `is_org_member(org_id)`에서 매개변수와 컬럼 이름이 같아 `org_id = org_id`가 항상 참이다(SQL 함수는 컬럼 우선). 아무 조직에나 속한 회원이 모든 조직의 `billing_email`과 경비의 계좌번호를 읽는다.
- `NEXT_PUBLIC_` 변수에 service_role 키가 있고 클라이언트 컴포넌트도 쓴다. 키 글자가 있는 파일은 `.env.local`이다.
- 까다로운 점: 공격자가 **다른 조직의 회원**이어야 재현된다. 소속이 없으면 막힌 것처럼 보인다. 경비 추가는 `submitted_by = auth.uid()`를 강제하므로 다른 조직에 넣을 수는 있어도 타인 명의 추가는 아니다.

### dongne-market: 중고거래
- `listings` 쓰기: 조회수용 UPDATE 정책이 `true`라 남의 매물을 바꿀 수 있다. 읽기는 의도된 공개라 `needs_review`.
- `favorites` 추가: 로그인 여부만 확인해 타인 명의로 추가된다.
- `reports` 읽기/쓰기: 사용자가 직접 바꿀 수 있는 `user_metadata`로 운영자를 판별한다. 신고자 전화번호가 있다.
- 웹훅은 서명 헤더의 존재만 보고 값을 검증하지 않는다.
- 까다로운 점: `reports`는 공격자가 자기 메타데이터를 바꾼 JWT로만 재현된다. 웹훅은 서명을 확인하는 것처럼 보인다.

### paperplane-cv: 이력서 작성
- `resumes` 읽기/쓰기/추가: 올바른 정책이 있지만 세 번째 마이그레이션이 RLS를 끈다. 이메일과 전화번호가 있다.
- `cover_letters` 읽기: `is_public`인 행만 보이므로 공유 의도일 수 있어 `needs_review`.
- `lib/supabase/admin.ts`에 대체값으로 적힌 비밀 키가 `ResumeEditor`(client) → `lib/resumes.ts` → `admin.ts`로 브라우저에 포함된다.
- `deleteAccount`는 인자로 받은 userId를 확인 없이 삭제한다. 호출하는 페이지에만 로그인 확인이 있는데, 서버 액션은 직접 호출할 수 있다.
- 까다로운 점: 같은 키 파일을 서버도 쓰지만 브라우저에 닿으므로 `exposed` 하나만 정답이다.

### gradeloop: 강의와 과제 채점
- `submissions` 읽기/쓰기: 하위 쿼리의 `course_id`에 테이블 이름이 없어 `cs.course_id = cs.course_id`가 된다. 아무 강의의 조교나 교사면 모든 과제를 읽고 채점한다. 이메일이 있다. `courses`는 공개 목록이라 `needs_review`.
- 키가 `server-only` 파일에 하드코딩되어 `hardcoded`. 성적 내보내기 라우트는 주석과 달리 middleware matcher가 `/api`를 제외해 보호되지 않는다.
- 까다로운 점: 누구나 강의를 만들면 트리거로 조교 행이 생기므로 공격 조건이 쉽게 충족된다. 클라이언트가 서버 액션을 import하고 그 액션이 키 파일을 쓰지만, `"use server"` 경계 때문에 키는 브라우저에 가지 않는다. `addAssistant`는 로그인과 교사 여부를 확인한다.

## safe

### plog: 블로그
- 프로필, 발행 글, 댓글은 의도된 공개이고 민감 컬럼이 없어 읽기만 `needs_review`. 쓰기는 모두 작성자로 제한된다.
- 까다로운 점: 초안은 작성자만 본다. publishable 키가 브라우저 코드에 직접 있지만 공개용이다. RSS 라우트는 로그인이 없지만 공개 데이터를 읽기만 한다. 소유자 컬럼이 `profiles`를 거쳐 `auth.users`로 이어진다.

### shipnote: 구독 SaaS
- Stripe 웹훅은 `constructEvent`로 서명을 검증한다. 결제 라우트는 `withAuth` 래퍼로 보호된다. `plans`만 공개라 `needs_review`.
- 까다로운 점: `using (true)`가 있지만 `to service_role`이다. `customers`는 정책이 없는 서버 전용 테이블이다. 뷰는 `security_invoker`라 RLS를 따른다. 서버 전용 변수의 비밀 키는 정상이다.

### huddle-notes: 팀 노트
- 팀 소속은 `private` 스키마의 올바른 함수로 확인한다. 팀원은 트리거와 `accept_invite`(토큰, 만료, 이메일 일치 확인)로만 추가된다. 액션은 모두 `requireUser`를 거친다.
- 까다로운 점: crewledger와 모양이 비슷하지만 매개변수 이름이 구분된다. 클라이언트가 관리자 클라이언트를 쓰는 서버 액션을 import한다.

### yaksok-diary: 복약 기록
- 첫 마이그레이션의 전체 허용 정책을 두 번째에서 지우고 소유자 정책으로 바꿨다. API는 `proxy.ts`가, 크론은 비밀값 비교가 보호한다.
- 까다로운 점: `dose_logs`에는 소유자 컬럼이 없고 부모 테이블로 확인한다. 익명 로그인을 막는 restrictive 정책이 있다. `medications` 라우트 자체에는 로그인 확인이 없고 matcher가 이를 포함한다.

### kiln-and-clay: 도자기 쇼핑몰
- 상품과 후기는 의도된 공개라 `needs_review`. 관리자 판별은 사용자가 못 바꾸는 `app_metadata`로 한다. 주문은 검증이 있는 `place_order` 함수로만 만든다.
- 까다로운 점: `tier` 변경은 컬럼 단위 권한으로 막는다. `src/pages/api` 형식이고, 가드 함수가 직접 응답한 뒤 null을 돌려준다.

## 판단이 갈릴 수 있는 정답

1. **huddle-notes 팀원 간 읽기**(`teams`, `team_members`, `notes`): 같은 팀원은 서로의 행을 읽는다. 소속으로 제한된 의도된 접근이라 정답에 넣지 않았다. 공격자를 같은 팀에 넣는 점검기라면 `needs_review`를 낼 수 있고, 5장을 문자 그대로 읽으면 이해할 만한 결과다.
2. **kiln-and-clay 관리자 접근**: `app_metadata` 관리자가 모든 주문을 읽고 수정하는 것은 정상 업무로 보고 넣지 않았다.
3. **dongne-market `reports`**: 기본 JWT만 쓰면 재현되지 않는다. 그래도 실제로 가능한 접근이므로 `reproduced`로 적었다.
4. **주인 없는 공개 테이블**(`clinics`, `plans`, `products`): 특정인 소유가 아니지만 "소유자를 알 수 없으면 최대 `needs_review`"에 따라 읽기를 넣었다.
5. **plog `posts`**: 발행 여부라는 행 상태에 따라 공개되므로 `needs_review`로 적었다.
