# Intent: 영어 Office 문서 편집·PDF 변환 착지 페이지 2개

Author: growth-operator (agent). Status: draft. Created: 2027-01-02.
Trigger: growth-10k.md 레버 1(영어 /en/ 노출). 0072·0077에 이어 같은 편집기의 아직 안 다룬 docx·xlsx·pptx 편집과 Convert to PDF를 연다.

## Problem
영어 가이드에 Office 없이 docx·xlsx·pptx를 고치려는 검색, Word·Excel·PowerPoint를 PDF로 바꾸려는 검색을 받는 페이지가 없다(있는 것은 PDF 글자 수정, HWP). 설치·가입 없이 브라우저 탭에서 끝나고, 새 파일로 저장해 원본을 남길 수 있다는 점을 차별점으로 삼는다.

## Proposed outcome
페이지마다 색인 확인 뒤 28일에 노출 75 이상, 클릭 3 이상.

## Change (자동 머지 허용 경로)
| URL | 노리는 검색어 |
|---|---|
| /en/guide/edit-word-document-online.html | edit word document online free no sign up, edit docx online without office, edit excel file online, edit powerpoint online |
| /en/guide/convert-word-to-pdf-online.html | word to pdf online free no sign up, convert docx to pdf, excel to pdf, powerpoint to pdf |
- 들어오는 링크(관련 글 목록에만 1줄씩): 허브 en/guide/index.html(목록 li 2개, ItemList 28), edit-pdf-online(두 페이지), hwp-to-pdf(convert-word), online-clipboard-for-files-and-images(edit-word). 두 새 페이지는 서로 링크.
- 색인 보강 링크 3줄: send-text-from-phone-to-pc → extract-text-from-image, transfer-photos-iphone-to-windows-without-cable → compress-image-online, online-clipboard-for-files-and-images → remove-background-from-image.
- sitemap(새 URL 2개, 허브·고친 기존 5개 lastmod 01-02), llms.txt, llms-full.txt(build-llms-full.mjs로 재생성).
- 각 본문에서 /en/ 로 "online clipboard" 링크 1개. hreflang은 자기 자신 en 1줄만. GA 태그 없음.

## 라이브 확인 (2027-01-02, https://www.clipboardapp.org/en/, ?internal=1 표시 후 앱 언어를 English로 바꿔서, 새 방 'office-guide-test', 더미 파일만)
- 더미: python 표준 라이브러리로 만든 docx(4줄, 1,753 B), xlsx(8칸+SUM, 2,143 B), pptx(2장, 5,391 B).
- 업로드: Choose files, "3 file(s) uploaded!", 이어서 초대 창("Invite to 'office-guide-test'")이 떠서 닫음. 방 문구 "Auto-encrypted room", "Only devices in this room can open it. No password needed", "Text and files kept 1 day", "5GB per file".
- 파일 ⋯ 메뉴(데스크톱): Edit / Convert to PDF / Share via QR code / Delete.
- Edit: 편집기(office.clipboardapp.org)가 새 탭. docx 탭: File, Home, Insert, Draw, Layout, References, Collaboration, View. 원래 탭 "The editor is open in a new tab Edit in the editor tab and save (⌘S or File > Save) to replace the original in this room. Keep this tab open.", 버튼 "Save ▾", "Go to the editor tab". Save ▾ = "Save (overwrite original)" / "Save to room as…" / "Download". 저장 전 편집기 안내 "Not saved to the room yet. Press ⌘S when you are done."
- docx: Total 120 → 150, Save to room as… → 이름 창 "New file name to save in the room"(기본 ..._edited.docx), "Saved: ...". 새 파일 25,306 B(방 줄 24.7 KB)에 Total 150, 원본은 올린 파일과 바이트 동일.
- xlsx: B2 40 → 50, 합계 120 → 130. Download 받은 파일 8,352 B, B2 50·B4 130·SUM(B2:B3) 유지. 방 원본 바이트 동일.
- pptx: 1장 Total 120 → 150, ⌘S → "Saved to the room: cs-en-0079-slides.pptx. You can close this tab when you are done." 방 줄 하나가 5.3 KB → 18.4 KB로 바뀜(덮어쓰기). 받은 파일 Total 150, 2장 그대로.
- Convert to PDF: "✓ Converted to PDF: <이름>.pdf", 같은 방에 새 줄, 원본 유지. docx(원본) → 1쪽 51.6 KB, xlsx(원본) → 1쪽 27.8 KB, pptx(저장 후) → 2쪽 29.1 KB. 버튼 누름~줄 표시 6.5~7.5초. 세 PDF 모두 글자 추출됨(Total 120 / Total 120 / Total 150). 글꼴·간격·쪽 나눔은 비교하지 않음.
- 폰 크기(390x844, iPhone UA, Mac Aside 탭 에뮬레이션): ⋯ 메뉴 Edit / Share / Convert to PDF / Share via QR code / Delete. Edit는 같은 화면에서 열리고 탭·도구 막대 없음. docx: 줄을 누르고 글자 입력 → Modified, Save ▾ 메뉴 같은 3개, Download 파일에 "Total 120X" 확인. xlsx: 수식 줄·시트 탭만, B2 55 입력 → 합계 135(저장 안 함, 닫을 때 "You have unsaved changes..." 확인 창). pptx와 Convert to PDF 실행은 폰 크기에서 안 함. 실제 폰은 미시험.
- 끝난 뒤: 방의 더미 파일 7개 삭제, Leave room(내 방 7), 앱 언어 ko 복원, 에뮬레이션 해제, ~/Downloads의 받은 파일과 로컬 더미 삭제. 기존 방과 Everyone 탭은 열지 않았다(첫 화면인 Same network 목록은 지나갔고 아무것도 열지 않음).

## 쓰지 않은 것
doc·xls·ppt, 큰 파일, 이미지·차트·복잡한 표·매크로·특수 글꼴, 암호 파일, 동시 편집, Windows 단축키, "Save (overwrite original)" 메뉴 항목 자체(⌘S로 덮어쓰기만 확인), PDF 모양이 원본과 같다는 말, 변환이 어디서(브라우저/서버) 처리되는지, 실제 폰, 다른 도구(비교하지 않았다고 적음).

## Constraints
금지어 규칙(ops/content-rules.json), 확인한 사실만 사용. 새 암호화 주장·P2P 주장·'최초' 주장 없음. em dash 없음. 게이트 파일·앱 코드 수정 없음. 새 외부 주소·script 태그(JSON-LD 외) 없음.

## Measure
intent 0077과 같은 기준. 색인일부터 +7일·+28일에 GSC URL별 클릭·노출과 위 검색어별 순위를 본다.
- 성공(28일, 페이지마다): 노출 75 이상, 클릭 3 이상. 21일이 지나도 색인되지 않으면 그 자체를 결과로 적는다.
- Indexed: (색인 확인일 기록)

## Open questions
- "word to pdf"는 전용 도구가 상위라 롱테일(no sign up)만 받을 수 있다.
- 앱 동작: 폰 크기의 문서 편집기에서 어두운 테마일 때 파일 이름·Save ▾·메뉴 글자가 rgb(49,49,49)/배경 rgb(34,34,34)로 거의 안 보인다(에뮬레이션에서 계산값 확인). 앱 쪽 수정이 필요해 보인다.

## Result
- 2027-01-02: 로컬 작성, 메인 검수 대기
- 2027-01-02: 배포 b2901abd(auto/20270102-en-office-guides 자동 머지), 라이브 200. 메인 검수: 버튼·문구는 하위 에이전트 라이브 확인값, 수치는 더미 시험값이라고 밝힘, 보관 문장은 방 화면 문구 인용, 금지어 없음. 제목 "Need to fix something first?"를 "Need to change something before converting?"로 바꿈(뜻은 '먼저'지만 판정 오탐 방지). 별도 하위 에이전트 라이브 판정 pass, GSC 색인 요청 2. 색인 확인 01-09 URL 검사(재요청 금지).
