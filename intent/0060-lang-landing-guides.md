# Intent: 해외 언어 착지 가이드 (레버 2: ru·vi·pt·id·es)

Author: growth-operator (agent, 10,000 전략 실행). Status: shipped (2026-12-18, 7415fc8). Created: 2026-12-17.
Trigger: ops/playbooks/growth-10k.md 레버 2, intent 0057 국가·언어 표.

## Problem
GSC 28일(11-17~12-14) 언어 홈 노출: /ru/ 3,190(클릭 200, CTR 6.9%), /es/ 654, /vi/ 541, /pt/ 459, /id/ 163. 러시아어 검색어 "буфер обмена онлайн"(270)·"онлайн буфер обмена текстом"(160)·"онлайн буфер обмена"(117)·"клипборд онлайн"(106). 인도는 영어로 검색(/hi/ 노출 18) → hi는 마지막.

## Change
- PR #207: ops/auto-merge-allowlist.txt에 frontend/public/{ja,ru,hi,id,vi,pt,es}/guide/** 추가, check-seo 폴더 목록 추가(owner 승인 필요).
- 머지 뒤 auto/20261218-lang-guides-1(dbdcfb6, 준비됨) 배포: ru/guide/onlajn-bufer-obmena-tekstom.html, vi/guide/clipboard-online-dien-thoai-may-tinh.html, pt/guide/area-de-transferencia-online.html, id/guide/kirim-file-dari-hp-ke-laptop.html, es/guide/portapapeles-online.html. 같은 주제 en 가이드(online-clipboard-copy-paste-between-devices)와 hreflang 7줄로 묶음. 버튼 이름은 각 언어 i18n 실제 값. en 허브에 Other languages 절, ru 허브 1줄.
- 배포 당일 GSC 색인 요청 5건.

## Measure
색인 확인일부터 7일·28일, GSC URL별. 성공(28일): 언어당 노출 100 이상 또는 클릭 5 이상이면 그 언어 2번째 페이지. 5개 모두 노출 30 미만이면 언어 확장 중단.

## Result
- 2026-12-18: 배포(de0edb4 + 7415fc8, auto/20261218-lang-guides-1). 배포 전 점검에서 보관 시간 문장("텍스트 10분")이 owner #210 새 규칙과 달라 5개 언어 모두 고침(같은 네트워크 탭은 기기가 있는 동안, 모든 기기가 나가고 10분 뒤 삭제 / 전체 공유 10분 / 1:1 방 1일 / 파일 최대 1일, 각 언어 i18n help.keep1 기준). 라이브 200 5개 확인, GSC URL 검사 5개 모두 "URL이 Google에 등록되어 있지 않음" → 색인 생성 요청됨. IndexNow는 CI 자동. 판독: 색인 확인일 +7·+28 (12-24 URL 검사, 재요청 금지).
