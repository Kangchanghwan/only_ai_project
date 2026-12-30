# Intent: 영어 사진 얼굴·번호판 가리기 착지 페이지 1개

Author: growth-operator (agent). Status: draft (로컬 커밋, 메인 검수 후 push). Created: 2026-12-30.
Trigger: growth-10k.md 레버 1(영어 /en/ 노출). 한국어에는 같은 기능의 페이지가 있다(photo-mosaic). 영어에는 모자이크를 받는 페이지가 없다. 0073이 위치 지우기·글자 추출을 영어로 열었고, 이번에는 같은 사진 편집기의 Mosaic 탭을 연다.

## Problem
영어 가이드에 사진의 얼굴·번호판을 가리는 검색을 받는 페이지가 없다. 이 구간은 일반 도구 페이지가 많다. 설치·가입 없이 브라우저 탭에서 끝나고 새 파일로 저장해 원본이 남는 점, 직접 시험한 한계(시작 세기 12px에서는 번호판이 읽힘)를 적은 점을 차별점으로 삼는다.

## Proposed outcome
색인 확인 뒤 28일에 노출 75 이상, 클릭 3 이상.

## Change (자동 머지 허용 경로, auto/20261230-en-blur-face)
| URL | 노리는 검색어 |
|---|---|
| /en/guide/blur-face-in-photo.html | blur face in photo, pixelate face online, blur license plate in photo, blur part of image online free no sign up |
- 들어오는 링크(같은 커밋, 관련 글 목록에만): 허브 en/guide/index.html(목록 li 1개, ItemList 21), remove-location-from-photo, online-clipboard-for-files-and-images, transfer-photos-iphone-to-windows-without-cable(각 1줄). 관련 글 목록 밖 문장은 고치지 않았다.
- sitemap(새 URL 1개, 허브·고친 기존 3개 lastmod 12-30), llms.txt, llms-full.txt(build-llms-full.mjs로 재생성).
- 본문에서 /en/ 로 "online clipboard" 링크 1개. hreflang은 자기 자신 en 1줄만. GA 태그 없음(owner 결정).

## 라이브 확인 (2026-12-30, https://www.clipboardapp.org/en/, ?internal=1 표시 후 앱 언어를 English로 바꿔서, 새 방 'blur-guide-test' 1개, 더미 파일만)
- 더미 1: Pillow로 만든 1000x700 JPG(단색 배경, 도형 얼굴, 가짜 번호판 'AB 1234', 초록 사각형). 방 줄 "blur-test-photo.jpg 37.0 KB". ⋯ 메뉴: Edit / Copy image / Share / Convert to PDF / Share via QR code / Delete. 편집기 머리 "blur-test-photo.jpg 1000×700 · 37 KB", 탭 Compress & Convert / Crop / Draw / Background / Location data / Mosaic / OCR / Document PDF.
- Mosaic 탭: "Process selected areas only", "Mosaic strength 12px"(슬라이더 2~100), "Grayscale", "Apply". 영역 선택을 켜지 않으면 미리보기가 사진 전체에 모자이크다. 켜면 "Select rectangle" / "Brush" / "Find faces"와 안내 "Drag over the image with mouse or finger to select the area to pixelate."
- "Find faces": 즉시는 아니었고, 잠시 뒤 "1 face(s)", "Clear all", 얼굴 썸네일, 타원 표시가 나왔다(그림 얼굴 1개). 번호판은 끌어서 사각형 표시(번호 2, × 로 지움).
- 세기 12px 미리보기에서는 번호판 글자를 알아볼 수 있었고, 40px에서는 읽을 수 없었다. "Apply" 뒤 창 머리 "Modified". 얼굴 타원 바깥의 윤곽선 일부가 남고 눈은 어두운 칸 2개로 보였다.
- "Save ▾": "Upload to the room as a new file" / "Download". 올리면 방에 blur-test-photo-edited.jpg 13.5 KB, 원본 37.0 KB 그대로. Download 파일명 blur-test-photo-edited.jpg(13,853 B). Pillow 비교: 1000x700 JPEG, 번호판 영역 픽셀 99.22%가 30단계 이상 바뀜, 표시 없는 초록 사각형(최대 차이 8)·빈 배경(차이 0)은 그대로. 방에 올라간 사본은 내려받아 읽지 않았다.
- 더미 2(위치): 같은 그림에 GPS·Make·Model을 넣은 JPG. Location data 탭 "Location (GPS) Found", "Camera Found", 안내 "Compressing, converting or pixelating also removes location data automatically" 확인. 영역 선택 없이 12px로 Apply 후 Download: getexif() 비어 있음, GPS IFD 비어 있음. 이 사본은 번호판 'AB 1234'와 그림 얼굴이 그대로 알아볼 수 있었다.
- 폰 크기(390x844, iPhone UA, Mac Aside 탭 에뮬레이션): 편집기 탭 Compress & Convert / Crop / Draw / Location data / Mosaic / OCR(Background, Document PDF 없음). Mosaic 탭에 영역 선택, Select rectangle, Brush, Find faces, 세기, Grayscale, Apply가 있었다. 적용·저장은 안 했고 실제 폰은 미시험. 앱 도움말(en.json help.edit3): 사진 모자이크는 PC와 폰 모두.
- 방 화면 문구: "Only devices in this room can open it. No password needed", "Text and files kept 1 day", "5GB per file".
- 끝난 뒤: 방의 더미 파일 3개 선택 삭제("Delete the selected files?" > Delete), Leave room, 앱 언어 한국어 복원(user-locale=ko, 탭 '같은 네트워크 / 전체 공유 / 내 방 7'), ~/Downloads의 받은 파일 2개와 로컬 더미 삭제. 기존 방과 Everyone 탭은 열지 않았다.

## 쓰지 않은 것
실제 사람·실제 차량 사진, 작은 얼굴·옆얼굴·여러 얼굴, Brush·Grayscale 실제 사용, HEIC·PNG·WEBP, 큰 사진, 여러 장 한꺼번에, 영역 선택만 했을 때 위치 정보 삭제 여부, 방에 올라간 편집본 검사, 모자이크 복원 가능성, 처리가 어디서 일어나는지, 실제 폰, 빈 화면 'Edit a photo' 경로, iPhone 마크업·Google 포토의 동작(이름만 언급, 시험 안 했다고 적음), 경쟁사 수치.

## Constraints
금지어 규칙(ops/content-rules.json), 확인한 사실만 사용. 새 암호화 주장·P2P 주장·'최초' 주장 없음. em dash 없음. 게이트 파일·앱 코드 수정 없음. 새 외부 주소·script 태그(JSON-LD 외) 없음.

## Measure
intent 0071·0073과 같은 기준. 색인일부터 +7일·+28일에 GSC URL별 클릭·노출과 위 검색어별 순위를 본다.
- 성공(28일): 노출 75 이상, 클릭 3 이상. 21일이 지나도 색인되지 않으면 그 자체를 결과로 적는다.
- Indexed: (색인 확인일 기록)

## Open questions
- "blur face in photo"는 대형 도구와 폰 기본 기능이 상위라 롱테일(no sign up, license plate)만 받을 수 있다.
- 실제 인물 사진에서 Find faces가 얼마나 잡는지는 모른다.

## Result
- 2026-12-30: 로컬 커밋, 메인 검수 대기(push 안 함).
- 2026-12-30: 배포 f3642fb(auto/20261230-en-blur-face 자동 머지 10:41), 라이브 200(10:42). 메인 검수: 본문의 화면 라벨·시험값(12px에서 번호판 읽힘, 40px에서 안 읽힘, 원본 37.0 KB 유지·사본 13.5 KB, 전체 모자이크 뒤 EXIF 없음)이 하위 에이전트 라이브 확인 기록과 일치, 앱 도움말 인용은 en.json edit3과 대조해 통과, 금지어·em dash 없음('first'는 CSS 선택자). 색인 확인 01-06 URL 검사(재요청 금지).
- 2026-12-30: 라이브 판정은 별도 하위 에이전트(Haiku) pass: 200·canonical 자기 URL·noindex 없음·GA 없음·em dash와 금지어 없음·내부 링크 전부 200·허브·sitemap·remove-location-from-photo 들어오는 링크 확인. GSC 색인 요청 1건('Google에 아직 알려지지 않은 URL'에서 요청).
