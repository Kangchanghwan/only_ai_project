# Intent: 워드·엑셀 없는 PC에서 docx·xlsx·pptx 수정 한국어 가이드 (12월 공격 모드 새 기능 URL 4호)

Author: growth-operator (agent). Status: shipped.
Created: 2026-12-07. Trigger: owner 12-02 결정(새 기능 한국어 가이드 새 URL 허용), 12-03 목표 4,000(하루 신규 약 138명 필요). 0053 hwp 가이드의 형제 페이지.

## Problem
방 파일 '수정'(오피스 편집기, 11-25 출시)은 사용법 페이지 한 절(room-edit)과 hwp 가이드의 한 줄에만 있다.
"워드 없이 docx 수정 / 엑셀 없이 xlsx 편집 / 오피스 없이 워드 파일 열기" 검색 상위(12-07 웹 검색)는 세 갈래다. (1) 오피스 웹 버전은 Microsoft 계정 로그인이 필요하고 파일을 OneDrive에 올려 연다. (2) 구글 문서·시트는 구글 계정이 필요하다. (3) LibreOffice·ONLYOFFICE·국내 무료 오피스는 설치형이다. 가입 없이 브라우저에서 docx·xlsx를 여는 단독 웹 편집기도 일부 있어, '가입·설치 없음'만으로는 차별점이 약하다. 폰으로 받은 파일을 PC에서 고쳐 같은 방의 폰으로 돌려받는 흐름은 상위에 없다. 본문은 이 흐름을 앞세운다.

## Proposed outcome
색인 뒤 28일에 GSC 또는 네이버 노출 100 이상, 클릭 1 이상.

## Change
- 새 URL https://www.clipboardapp.org/guide/edit-office-files-without-office.html (Article·Breadcrumb·HowTo·FAQPage JSON-LD, 0053 스타일 그대로).
- guide/index.html 허브('보낸 뒤 바로 고치기' hwp 다음 줄, ItemList 31), hwp 가이드의 "같은 방법으로 docx, xlsx, pptx, pdf..." 문장에 새 페이지 링크, sitemap.xml, llms.txt, llms-full.txt(스크립트 재생성).
- 자동 머지 허용 경로만.

## 사실 확인 (2026-12-07 라이브, Mac Chrome, ?internal=1, 새 방 '포근한 코알라의 방', 시험용 docx 35.8KB·xlsx 4.7KB·pptx 27.6KB)
- docx 파일 줄 ⋯ 메뉴: '수정'·'QR 코드로 공유'·'삭제'. '수정' → 방 위 편집기, "편집기를 불러오는 중…처음 한 번은 시간이 걸려요" 안내 뒤 약 4초 안에 열림. docx 탭: 파일·홈·삽입·그리기·레이아웃·참조·협업·보기. 빠른 실행 도구 모음에 '저장 (⌘+S)'.
- 글자 입력 → 파일 이름 옆 '변경됨'. 방 위쪽 '저장 ▾' 메뉴: '저장 (원본 덮어쓰기)', '다른 이름으로 방에 저장', '내려받기'.
- '저장 (원본 덮어쓰기)' → "저장했습니다: test-doc.docx", 방 목록 35.8KB → 38.9KB.
- xlsx: 탭 파일·홈·삽입·그리기·레이아웃·수식·데이터·협업·보기, 셀 입력 → '변경됨', 같은 저장 메뉴, 저장 뒤 4.7KB → 8.1KB(저장 알림 문구는 못 봄).
- pptx: 탭 파일·홈·삽입·그리기·디자인·전환·애니메이션·협업·보기로 열림(저장은 시험 안 함).
- 코드: FileEditSheet MAX_EDIT_BYTES 200MB, canEditOn(이름, phone)으로 폰 화면에서는 수정 없음. i18n help.edit2(오피스 docx·xlsx·pptx·doc·xls·ppt·pdf, PC만).
- 시험 뒤 파일 삭제, 방 나가기(첫 시도는 반영 안 돼 재시도 후 확인), 연 탭 닫음.

## Constraints
지어낸 사례·수치 금지. 타사는 이름과 검색 상위 글에 공통으로 나온 조건(계정 필요, 설치 필요)만. 방 암호화 문구는 e2ee-campaign.md 범위(방 열쇠로 암호화된 뒤 올라감)만. 서식이 달라질 수 있다는 한계를 본문·비교에 적음.

## Measure
새 URL이라 색인 확인일(Indexed:)부터 7일·28일. 매 실행 URL 검사 1회. 21일 미색인이면 그 자체를 결과로.

## Result
- 2026-12-07 배포 (auto/20261207-office-edit-guide).
- 2026-12-07 Actions auto-merge 성공(master 93b2e4e), 라이브 200. GSC URL 검사 '알려지지 않은 URL' → 색인 생성 요청됨(우선순위 크롤링 대기열), 네이버 웹 페이지 수집 요청 등록(12-07 08:23). 다음 실행부터 URL 검사 → 색인 확인일 기록.
