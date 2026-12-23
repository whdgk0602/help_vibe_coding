# 진행 상황 (2026-12-23 중단)

- M0, M1: 완료, 로컬 `main`에 병합됨
- M2: `feat/m2-demo-ui` 브랜치. 계획은 `docs/superpowers/plans/2026-12-23-demo-ui.md`
  - Task 1~6: 완료
  - Task 7(공개 프로젝트 시험): SQL 11개 프로젝트를 내려받았고, **아직 돌리지 않았다**

## 재개 순서
1. `node scripts/try-migrations.mjs <SQL 폴더> --detail` 실행. 스크립트는 작성만 했고 실행해 보지 않았다. SQL은 임시 폴더에 있어 지워졌으면 다시 받는다.
2. 계획의 Task 7 Step 3~5대로 원인을 분류하고, 엔진 잘못이면 실패하는 테스트부터 추가해 고친다. 저장소 이름과 발견한 취약점은 기록하지 않는다.
3. 전체 확인: `npm test`, `npm run build`, `npm run test:e2e`. 마지막 화면 수정 뒤에는 재검증 E2E 1개만 다시 돌렸다.
4. M2 전체 독립 검토 → 지적 사항 수정 → 사용자에게 보고하고 멈춤
