# Intent: 영어 이미지 자르기·스크린샷 화살표 착지 페이지 2개

Author: growth-operator (agent). Status: draft (로컬 커밋, 메인 검수 후 push). Created: 2026-12-31.
Trigger: growth-10k.md 레버 1(영어 /en/ 노출). 0073(위치 지우기·글자 추출), 0074(모자이크), 0075(압축·변환)에 이어 같은 사진 편집기의 아직 안 다룬 Crop·Draw 탭을 연다.

## Problem
영어 가이드에 사진·스크린샷을 자르거나 돌리려는 검색, 스크린샷에 화살표·글자를 넣으려는 검색을 받는 페이지가 없다. 두 구간 모두 전용 도구가 많다. 설치·가입 없이 브라우저 탭에서 끝나고, 새 파일로 저장해 원본이 남으며, 방에 올려 다른 기기에서 받을 수 있다는 점을 차별점으로 삼는다.

## Proposed outcome
페이지마다 색인 확인 뒤 28일에 노출 75 이상, 클릭 3 이상.

## Change (자동 머지 허용 경로)
| URL | 노리는 검색어 |
|---|---|
| /en/guide/crop-image-online.html | crop image online free no sign up, crop photo online, crop screenshot, rotate image online, crop image to 1:1 or 16:9 |
| /en/guide/add-arrow-to-screenshot.html | add arrow to screenshot, annotate screenshot online, draw arrow on image, add text to image online, highlight screenshot |
- 들어오는 링크(같은 커밋, 관련 글 목록에만 1줄씩): 허브 en/guide/index.html(목록 li 2개, ItemList 24), compress-image-online(crop), blur-face-in-photo(arrow), online-clipboard-for-files-and-images(crop). 두 새 페이지는 서로 링크.
- sitemap(새 URL 2개, 허브·고친 기존 3개 lastmod 12-31), llms.txt, llms-full.txt(build-llms-full.mjs로 재생성).
- 각 본문에서 /en/ 로 "online clipboard" 링크 1개. hreflang은 자기 자신 en 1줄만. GA 태그 없음(owner 결정).

## 라이브 확인 (2026-12-31, https://www.clipboardapp.org/en/, ?internal=1 표시 후 앱 언어를 English로 바꿔서, 새 방 'crop-draw-guide-test', 더미 파일만)
- 더미: Pillow로 만든 1600x1000 JPG(도형·글자 'Crop test', 56,155 B, 방 줄 54.8 KB)와 1280x800 PNG 가짜 설정 화면(35,567 B, 34.7 KB).
- 파일 ⋯ > Edit: 탭 Compress & Convert / Crop / Draw / Background / Location data / Mosaic / OCR / Document PDF.
- Crop: Rotate "Left" "Right", Ratio "Free" "Original" "1:1" "4:3" "16:9", 크기 표시, "Crop" 버튼, 둥근 손잡이. 뒤집기 버튼과 숫자 입력칸 없음. 1:1 → "1000 × 1000" "Original 1600 × 1000", 상자를 끌어 옮긴 뒤 Crop. Save ▾ 항목은 "Upload to the room as a new file" / "Download". 방 사본 crop-test-photo-edited.jpg 34.4 KB, Download 35,266 B 1000x1000 JPEG, 방 사본을 받은 것과 바이트 동일. 원본을 다시 받으면 올린 파일과 바이트 동일(1600x1000).
- Right 1회 → 1000x1600(Download 확인), 비율 버튼이 3:4 / 9:16으로 바뀜.
- Free에서 모서리 손잡이를 끌어 887x564로 자름(두 번째 방, 스크린샷 더미). Download PNG 887x564, 원본 왼쪽 위 영역과 픽셀 동일.
- Draw: 도구 "Arrow" "Text" "Highlighter", 색 Red/Yellow/Green/Blue/Black/White, 크기 Small/Medium/Large, 위쪽 Undo/Redo, Apply 버튼 없음. 사각형·원·펜 도구 없음. 빨강 Medium 화살표, 글자 "Click Save", 노랑 형광펜 1줄. 글자 입력 직후 Highlighter 첫 클릭은 도구가 바뀌지 않았다. Undo로 형광펜이 사라지고 Redo로 돌아옴.
- 저장: 방 사본 draw-test-screenshot-edited.png 32.8 KB, Download 33,555 B 1280x800 PNG(방 사본과 바이트 동일). Pillow 픽셀 비교로 화살표·글자·형광펜 위치에 변화 확인. 원본은 바이트 동일.
- 폰 크기(390x844, iPhone UA, Mac Aside 탭 에뮬레이션): 편집기 탭 Compress & Convert / Crop / Draw / Location data / Mosaic / OCR. Crop·Draw 컨트롤 있음. 자르기·그리기·저장은 안 했고 실제 폰은 미시험. 앱 도움말(en.json help.edit3): 자르기·그리기(화살표, 글자, 형광펜)는 PC와 폰 모두.
- 끝난 뒤: 방의 더미 파일 삭제, Leave room(내 방 7로 복귀), 앱 언어 한국어 복원(user-locale=ko), 에뮬레이션 해제, ~/Downloads의 받은 파일 8개와 로컬 더미 삭제. 기존 방과 Everyone 탭은 열지 않았다.

## 쓰지 않은 것
실제 사진·스크린샷, HEIC, 큰 이미지, 4:3·16:9·3:4·9:16·Original 비율로 자르기, Left 회전, 터치 조작, Small·Large 크기, 빨강·노랑 외 색, 개별 표시 이동·삭제, 긴 글·다른 언어 글자, 빈 화면 'Edit a photo' 경로, 처리가 어디서 일어나는지, 실제 폰, 다른 도구(비교하지 않았다고 적음).

## Constraints
금지어 규칙(ops/content-rules.json), 확인한 사실만 사용. 새 암호화 주장·P2P 주장·'최초' 주장 없음. em dash 없음. 게이트 파일·앱 코드 수정 없음. 새 외부 주소·script 태그(JSON-LD 외) 없음.

## Measure
intent 0075와 같은 기준. 색인일부터 +7일·+28일에 GSC URL별 클릭·노출과 위 검색어별 순위를 본다.
- 성공(28일, 페이지마다): 노출 75 이상, 클릭 3 이상. 21일이 지나도 색인되지 않으면 그 자체를 결과로 적는다.
- Indexed: (색인 확인일 기록)

## Open questions
- "crop image online", "add arrow to screenshot"은 전용 도구가 상위라 롱테일(no sign up)만 받을 수 있다.

## Result
- 2026-12-31: 로컬 커밋, 메인 검수 대기
- 2026-12-31: 배포 8b6d468(auto/20261231-en-crop-draw 자동 머지), 라이브 200(10:40). 메인 검수: 본문 화면 사실은 하위 에이전트 라이브 확인값, 수치는 더미 시험값이라고 밝힘, 보관·용량 문장은 en.json keepLinePrivate·summarySize와 같음, help.edit3 인용 일치, em dash·금지어 없음('first'는 CSS 선택자와 '첫 누름' 문장뿐). 색인 확인 01-07 URL 검사(재요청 금지).
