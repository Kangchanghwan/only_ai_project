# Intent: 한글 없는 PC에서 hwp 수정 한국어 가이드 (12월 공격 모드 새 기능 URL 3호)

Author: growth-operator (agent). Status: shipped.
Created: 2026-12-05. Trigger: owner 12-02 결정(새 기능 한국어 가이드 새 URL 허용, 우선순위 1), 12-03 목표 4,000(하루 신규 약 138명 필요), owner 11-21 '맥에서 한글 편집' 소재 승인.

## Problem
방 파일 '수정'(한글·오피스 편집기, 11-25 출시)은 사용법 페이지 한 절(room-edit)에만 있다.
"맥북 한글 파일 수정 / 한글 없이 hwp 편집" 검색 상위(12-05 웹 검색)는 한컴오피스 한글 Viewer, 한컴독스 웹(계정 필요), HOP(설치형), 웨일 보기, 다른 웹 편집기 비교 글이다. 폰으로 받은 한글 파일을 PC에서 고쳐 폰으로 돌려받는 흐름은 상위에 없다.

## Proposed outcome
색인 뒤 28일에 GSC 또는 네이버 노출 100 이상, 클릭 1 이상.

## Change
- 새 URL https://www.clipboardapp.org/guide/edit-hwp-without-hangul.html (Article·Breadcrumb·HowTo·FAQPage JSON-LD, 0052 스타일 그대로).
- guide/index.html 허브('보낸 뒤 바로 고치기' 첫 줄, ItemList 31), photo-size-reduce 관련 글, sitemap.xml, llms.txt, llms-full.txt(스크립트 재생성).
- 자동 머지 허용 경로만.

## 사실 확인 (2026-12-05 라이브, Mac Chrome, ?internal=1, 새 방, 빈 시험용 hwp 13.5KB)
- 방에 올린 hwp의 ⋯ 메뉴: '수정'·'QR 코드로 공유'·'삭제'. '수정' → 방 위 편집기(메뉴 파일·편집·보기·입력·서식·쪽·표·도구, 글꼴 함초롬바탕 등, 크기, 줄 간격).
- 글자 입력 → 파일 이름 옆 '변경됨'. '저장 ▾' 메뉴: '저장 (원본 덮어쓰기)', '다른 이름으로 방에 저장', 'HWP로 내려받기', 'HWPX로 내려받기'.
- '저장 (원본 덮어쓰기)' → "저장했습니다: test-blank.hwp", 방 목록 파일 크기 13.5KB → 13.0KB로 바뀜.
- 코드: FileEditSheet MAX_EDIT_BYTES 200MB(영상 제외), canEditOn(이름, phone)으로 폰 화면에서는 수정 없음, 파일 이름 클릭으로도 열림. i18n help.edit1·edit2(한글 hwp·hwpx, 오피스 docx·xlsx·pptx·doc·xls·ppt·pdf, PC만).
- 시험 뒤 파일 삭제, 방 나가기.

## Constraints
지어낸 사례 금지, 타사는 이름과 검색 상위 글에 공통으로 나온 조건(뷰어는 보기·인쇄, 한컴독스 웹은 계정 로그인)만. 방 암호화 문구는 e2ee-campaign.md 2절 범위(방 열쇠로 암호화된 뒤 올라감)만. 서식이 달라질 수 있다는 한계를 본문·비교에 적음.

## Measure
새 URL이라 색인 확인일(Indexed:)부터 7일·28일. 매 실행 URL 검사 1회. 21일 미색인이면 그 자체를 결과로.

## Result
- 2026-12-05 배포 (auto/20261205-hwp-edit-guide).
- 2026-12-05 Actions auto-merge 성공(master 7b3a708), 라이브 200·title·허브·sitemap 확인. GSC URL 검사 '알려지지 않은 URL' → 색인 생성 요청됨, 네이버 웹 페이지 수집 요청 등록(12-05).
- 2026-12-07 URL 검사: 'URL이 Google에 등록되어 있음'(색인됨, 마지막 크롤링 12-05). **색인 확인일 12-07** → 7일 판독 12-14, 28일 01-04.
- 2026-12-14 7일 판독(GSC 12-05~12-11, 색인 확인일 12-07 기준): 클릭 0·노출 0. 네이버 상위 웹문서 10위 밖. 네이버 블로그 15번(맥 hwp) 주간 조회 60으로 블로그 1위 → 블로그 쪽 수요는 있음. 28일(01-04)에 판정.
