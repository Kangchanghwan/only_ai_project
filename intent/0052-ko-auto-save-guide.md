# Intent: 새 기능 '자동 저장' 한국어 가이드 (12월 공격 모드 새 기능 URL 2호)

Author: growth-operator (agent). Status: shipped.
Created: 2026-12-04. Trigger: owner 12-02 결정(새 기능 한국어 가이드 새 URL 허용, 우선순위 1), 12-03 목표 4,000(하루 신규 약 138명 필요).

## Problem
받기 폴더 '자동 저장'(11-29~12-01 출시)은 폴더 공유 가이드(0051) 한 단계와 ways.html에만 있다.
"핸드폰 사진 컴퓨터 자동 저장/백업" 검색 상위(12-04 웹 검색)는 USB 케이블, 구글 포토·iCloud·삼성 플로우·원드라이브 백업, 휴대폰과 연결 앱이다. 계정·설치 없이 폰에서 보낸 사진을 PC 폴더에 바로 쌓는 방법은 상위에 없다.
백업으로 오해되지 않게 "받기 안 눌러도 바로 / 탭 열어 둔 동안 / 클라우드 백업과 다름"을 제목·본문에 넣었다.

## Proposed outcome
색인 뒤 28일에 GSC 또는 네이버 노출 100 이상, 클릭 1 이상.

## Change
- 새 URL https://www.clipboardapp.org/guide/phone-photos-auto-save-to-pc-folder.html (Article·Breadcrumb·HowTo·FAQPage JSON-LD, folder-share-auto-upload 스타일 그대로).
- guide/index.html 허브(ItemList 30, '파일 옮기기' 폴더 공유 다음 줄), folder-share-auto-upload 관련 글, sitemap.xml, llms.txt, llms-full.txt(스크립트 재생성).
- 자동 머지 허용 경로만.

## 사실 확인 (2026-12-04 라이브, Mac Chrome, ?internal=1, 새 방, 더미 PNG)
- 방에 파일이 없을 때는 아래 막대가 없고, 파일이 생기자 '전체 선택'·'자동 저장' 막대가 나타남.
- '자동 저장' → 폴더 고르기(OPFS 폴더를 돌려주는 시험용 대체 함수) → 방에 있던 4개가 '스캔 문서/…', '스캔 문서/영수증/…' 구조 그대로 저장, 버튼 '저장 중' + 숫자 4, 접근성 이름 "저장 4개 · 실패 0개 · 누르면 그만 받아요". 다시 누르자 '자동 저장'으로 돌아옴.
- 방 파일(잠금 표시)은 풀어서 저장됨.
- 코드(useReceiveFolder.js): 모바일·전체 공유에서는 사용 불가(available), 파일만(getFiles), 원본에서 지워진 파일은 내 폴더에서 지우지 않음, 같은 이름이 있으면 내용이 같을 때 복사본을 남기지 않고 다르면 numberedName "이름 (1).확장자", 열쇠 없는 잠긴 파일은 건너뜀(NEED_PASSWORD → skipped), 탭 나감·방 바뀜·다른 탭 시작 시 끝남. 같은 네트워크 탭은 ipRoomId가 있어 사용 가능.
- 시험 뒤 방 나가기, OPFS 시험 폴더 삭제.

## Constraints
지어낸 사례 금지, 방 암호화 문구는 e2ee-campaign.md 2절 범위만(이 페이지는 "방 열쇠로 풀어서 저장"만 씀). 타사 수치 없음.

## Measure
새 URL이라 색인 확인일(Indexed:)부터 7일·28일. 매 실행 URL 검사 1회. 21일 미색인이면 그 자체를 결과로.

## Result
- 2026-12-04 배포 (auto/20261204-autosave-guide).
- 2026-12-05 URL 검사: '알려지지 않은 URL'(크롤링 기록 없음, 사이트맵 참조 표시 없음). 12-04 색인 요청은 대화 세션에서 함 → 재요청 안 함, 다음 실행 다시 검사.
- 2026-12-07 URL 검사: 'URL이 Google에 등록되어 있음'(색인됨, 마지막 크롤링 12-05). **색인 확인일 12-07** → 7일 판독 12-14, 28일 01-04.
- 2026-12-14 7일 판독(GSC 12-05~12-11, 색인 확인일 12-07 기준): 클릭 0·노출 1·2.0위(검색어 'clipboardapp'). 네이버 상위 웹문서 10위 밖. 노출 거의 없음 → 28일(01-04)에 판정.
