# 디자인 기준선: 실서버 메인 공유 화면 (2026-12-17)

## 원하는 것
실서버 www.clipboardapp.org 메인 공유 화면(PC·모바일)을 디자인 문서(`docs/design/system.md`, `docs/design/screens/main-share.md`)와 Penpot 보드로 옮겨, 이후 화면 작업의 기준선으로 삼는다.

## 이유
화면을 고칠 때 비교할 기준 문서가 없다. 실서버와 같은 보드·토큰이 있어야 Designer·Developer·QA가 같은 기준으로 판단할 수 있다.

## 제약
- 범위: 메인 공유 화면 1개(PC·모바일). 새 기능 제안 없음.
- 작업 폴더 `cs-docs-design`, 브랜치 `docs/design-baseline`. 로컬 커밋만. push·PR·머지·배포 금지(owner가 직접).
- 실서버 파일 업로드·삭제 금지.

## 통과 기준
- 픽셀 차이 3% 이하(Penpot 내보내기 vs 실서버 스크린샷). 아이콘·QR·아바타 영역은 마스크로 제외(owner 결정 2026-12-17).
- Designer 문서 커밋, Developer 테스트 통과, QA 대조 통과, Release 커밋 일치.

## 결과 (2026-12-17 13:41 KST 기준)
| 항목 | 결과 | 근거 |
|---|---|---|
| Designer 문서 커밋 | 통과 | 307e9e4, 9b885ac(PC 입력창 분리) |
| QA 픽셀 대조 | **실패** | PC 8.02%→6.31%→4.07%, 모바일 15.16%→15.16%→13.92% (0a3875d, `docs/design/pixel-compare-2026-12-17.md`) |
| Developer 테스트 | **미실행** | 권한 막힘은 해소. `npx vitest run` 시작 단계 실패: `ERR_MODULE_NOT_FOUND: Cannot find package vite` — 작업 폴더 frontend에 node_modules 없음(CLI-7) |
| Release 커밋 일치 | 통과 | `git log -3`·`git status` 보고와 브랜치 일치, 미커밋 파일 없음(CLI-8) |

## 열린 질문 (owner 결정)
1. 모바일 보드를 Designer가 고친 뒤 다시 잴지(추천: 고침 — 입력창 배경·버튼 색 차이는 `system.md` 색 토큰 오류 가능성).
2. PC 남은 4.07% 처리(추천: 모바일 수정 결과 후 결정).
3. 작업 폴더 frontend에서 `npm install` 허용 여부(node_modules만 생김, 커밋 대상 아님) — 허용 시 테스트 재실행.
