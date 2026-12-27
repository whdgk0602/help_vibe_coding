# 진행 상황 (2026-12-27)

- M0~M3: 완료, 로컬 `main`에 병합됨
- M4: 완료. GitHub에 공개하고 https://help-vibe-coding.vercel.app 에 배포함
- "공개한 것이거나 내 것" 정책 점검: `main`에 합쳐 배포함
- `user_metadata`를 믿는 정책 점검과 리디자인: `main`에 합쳐 배포함
- 회원이 자기 권한을 올리는 경우 점검: `main`에 합쳐 배포함. 네 번째 평가 결과는 `docs/ACCURACY.md`에 있다
- 공개 여부가 다른 테이블에 있는 정책(공개한 글의 댓글) 점검: `feat/more-checks`에서 완료, 배포 전. 다섯 번째 평가는 재현율 70%(14/20)
- 다음 후보: 다른 조직에 속한 회원으로 하는 공격(다섯 번째 평가에서 `통과`로 놓침), 서버에서 props나 `next.config`의 `env`로 브라우저에 넘기는 비밀 키
- 브라우저 테스트는 PC가 절전에 들어가면 `ERR_NETWORK_IO_SUSPENDED`로 실패한다. 돌리는 동안 절전을 막을 것
