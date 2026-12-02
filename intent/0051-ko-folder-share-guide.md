# Intent: 새 기능 '폴더 공유' 한국어 가이드 (12월 공격 모드 첫 새 기능 URL)

Author: growth-operator (agent). Status: shipped.
Created: 2026-12-03. Trigger: owner 12-02 결정(12월 목표 2,000, 새 기능 한국어 가이드 새 URL 허용, 우선순위 1).

## Problem
12-31 원본 28일 사용자 2,000에는 평일 하루 신규 약 74명이 필요하다(12-02 기준 약 56명).
폴더 공유(#147~, 11-29~12-01 출시)는 ways.html 한 절과 앱 도움말(help.send6)에만 있고, 검색으로 들어올 전용 페이지가 없다.
"폴더 공유" 검색 상위(12-03 웹 검색)는 전부 윈도우 네트워크 공유 폴더 설정(마이크로소프트·LG·삼성 지원 문서, 블로그)이다. 설치·권한 설정 없이 폴더째 넘기는 상황을 다루는 글은 상위에 없다.
기존 same-wifi-file-share("같은 와이파이 파일 공유, 공유폴더 설정 없이")와 겹치지 않게, 제목은 "폴더째 공유하기 / 폴더에 넣으면 자동으로"로 잡았다.

## Proposed outcome
색인 뒤 28일에 GSC 또는 네이버 노출 100 이상, 클릭 1 이상.

## Change
- 새 URL https://www.clipboardapp.org/guide/folder-share-auto-upload.html (HowTo·FAQPage·Article·Breadcrumb JSON-LD, send-file-by-qr-code 스타일 블록 그대로 복사).
- guide/index.html 허브(ItemList 29, '파일 옮기기' 첫 줄), sitemap.xml, llms.txt, llms-full.txt(스크립트 재생성), 네이버 노출 상위 pc-to-pc-file-transfer-without-usb.html 관련 글 링크.
- 자동 머지 허용 경로만.

## 사실 확인 (2026-12-03 라이브, Mac Chrome, ?internal=1, 더미 파일)
- '파일 선택' 옆 ▾ → 메뉴 '파일 선택'/'폴더 공유'. 폴더(파일 2개, 하위 폴더 1개)를 고르자 확인 없이 바로 올라가고 '폴더공유-시험', '폴더공유-시험 › 하위폴더' 두 묶음 + '실시간'.
- 폴더에 파일 추가 → 약 9초 안에 방에 나타남(코드 FOLDER_POLL_MS 3000). 폴더에서 지움 → 방에서도 사라짐.
- 아래 막대 '자동 저장' → 고른 폴더에 '폴더공유-시험/메모-1.txt', '폴더공유-시험/하위폴더/메모-2.txt'로 저장, 다시 누르면 멈춤.
- 비밀번호 잠금을 켠 뒤 '폴더 공유' → "비밀번호 잠금이 켜져 있으면 폴더 공유를 쓸 수 없어요."
- 다른 폴더를 고르면 앞 공유는 '오프라인'으로 바뀌고 올라간 파일은 남음.
- 코드: 제외 이름(점으로 시작, ~$, .tmp/.part/.crdownload/.key/.pem, Thumbs.db, desktop.ini), 최대 1000개·깊이 8(루트 포함), 전체 공유 불가(reasonGlobal), 메뉴는 showDirectoryPicker 지원 브라우저에서만.
- 시험 파일은 '모든 파일 삭제'로 지우고, 잠금 풀고, 브라우저 OPFS 시험 폴더도 지움. (폴더 선택 창은 OPFS 폴더를 돌려주는 시험용 대체 함수로 열었다.)

## Constraints
지어낸 사례 금지, 방 암호화 문구는 e2ee-campaign.md 2절 범위("방에서는 파일 이름과 내용이 내 기기에서 방 열쇠로 암호화, 방 열쇠는 서버로 가지 않음")만. 같은 네트워크 탭은 암호화 서술 없음.

## Measure
새 URL이라 색인 확인일(Indexed:)부터 7일·28일. 매 실행 URL 검사 1회(색인 재요청은 하지 않음). 21일 미색인이면 그 자체를 결과로.
12-04 네이버 14번(폴더 공유) 글에서 이 페이지로 링크한다.

## Result
- 2026-12-03 배포 (master 5a77f89, auto/20261203-folder-share-guide, Actions auto-merge 성공). 라이브 title·허브 링크 확인.
