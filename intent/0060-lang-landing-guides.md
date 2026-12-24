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
- 2026-12-21: 두 번째 페이지 2개 배포(ab9fee8, auto/20261221-lang-guides-2, 자동 머지, 라이브 200). ru/guide/peredat-tekst-s-telefona-na-kompyuter.html("передать текст с телефона на компьютер онлайн" 묶음: GSC /ru/ 28일 '…на пк онлайн' 1/21/7.5위 등, 첫 페이지의 буфер обмена 의도와 겹치지 않게 '텍스트 폰→PC'), es/guide/pasar-archivos-del-celular-a-la-pc-sin-cable.html(/es/ 28일 검색어 30개가 모두 portapapeles online 계열이라, 국가 필터에서 보인 파일 전송 의도(snapdrop/pairdrop alternative 등)로 '케이블 없이 폰→PC 파일'; 이 검색어 자체는 GSC에 없음). hreflang은 자기 언어 1줄만(다른 언어 짝 페이지 없음). 사실은 ru.json·es.json·llms.txt·기존 가이드에 있는 것만(96KB 텍스트, 200MB ZIP 분리, 5GB·10GB, 100MB 이어 올리기, 자동 저장 조건) 메인이 원문 대조. GSC 색인 요청 2건(둘 다 '등록되어 있지 않음' → 요청됨). 판독: 색인 확인일 +7·+28.
- 2026-12-24 URL 검사(재요청 없음): 첫 페이지 5개 색인 0/5. es·pt·vi = 발견됨-색인 안 됨(크롤링 전), ru·id = 크롤링됨-색인 안 됨(12-18 크롤링). 2번째: es pasar-archivos = 색인 생성됨(들어오는 내부 링크 0개였는데도), ru peredat-tekst = 크롤링됨-색인 안 됨(12-21). 원인 후보: /es/ /pt/ /id/ /vi/ 언어 홈이 그 언어 가이드로 링크하지 않음(LandingContent.vue LINKS가 빈 배열, /ru/만 옛 가이드 3개). 조치: (1) 영어 허브 Other languages에 ru·es 2번째 추가(141dc65, 자동 머지·라이브), (2) es·pt·id 홈 → 가이드 링크 PR #220(앱 화면이라 owner 머지, vi는 0064 판독 끝난 01-03 뒤). 다음 URL 검사 12-31, 21일 미색인 판정 01-08.
