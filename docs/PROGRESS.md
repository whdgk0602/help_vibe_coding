# 진행 상황 (2026-12-24)

- M0~M3: 완료, 로컬 `main`에 병합됨
- M4: 완료. GitHub에 공개하고 https://help-vibe-coding.vercel.app 에 배포함
- 다음: 리디자인(디자인 대기). "공개한 것이거나 내 것" 정책 점검은 `feat/shared-row-policies`에서 구현과 두 번째 평가까지 끝남. 단위 테스트 450개, 빌드, 브라우저 테스트 27개 확인함. 남은 것: `main` 병합 승인. 다음 후보: `user_metadata`를 믿는 정책
- 브라우저 테스트는 PC가 절전에 들어가면 `ERR_NETWORK_IO_SUSPENDED`로 실패한다. 돌리는 동안 절전을 막을 것
