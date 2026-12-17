# Intent: 해외 언어 착지 가이드 (레버 2: ru·vi·pt·id·es)

Author: growth-operator (agent, 10,000 전략 실행). Status: proposed (PR #207 머지 대기). Created: 2026-12-17.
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
