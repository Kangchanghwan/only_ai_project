# Intent: 영어 사진 위치 지우기·사진 글자 추출 착지 페이지 2개

Author: growth-operator (agent). Status: draft (로컬 커밋, 메인 검수 후 push). Created: 2026-12-29.
Trigger: growth-10k.md 레버 1(영어 /en/ 노출). 한국어에는 같은 기능의 페이지가 있다(photo-location-remove, photo-text-extract-ocr, 12-17). 영어에는 사진 편집(위치 정보 지우기, OCR)을 받는 페이지가 없다. 0072가 문서·영상 편집을 영어로 열었고, 이번에는 사진 쪽 두 기능을 같은 방식으로 연다.

## Problem
영어 가이드 18개 중 사진 안의 정보를 다루는 것이 없다. "remove location from photo", "extract text from image" 계열은 일반 도구 페이지가 많은 경쟁 구간이다. 설치·가입 없이 브라우저 탭에서 끝나고, 폰의 기본 기능(iPhone 공유 옵션, Live Text, Google Lens)과 공정하게 나란히 놓는 점을 차별점으로 삼는다.

## Proposed outcome
색인 확인 뒤 28일에 2개 페이지 합 노출 150 이상, 클릭 6 이상.

## Change (자동 머지 허용 경로, auto/20261229-en-photo-guides)
| URL | 노리는 검색어 |
|---|---|
| /en/guide/remove-location-from-photo.html | remove location from photo, remove gps from photo, remove exif data online, remove metadata from photo before sending |
| /en/guide/extract-text-from-image.html | extract text from image, image to text, copy text from photo to pc, ocr online free no sign up |
- 들어오는 링크(같은 커밋, 관련 글 목록에만): 허브 en/guide/index.html(목록 li 2개, ItemList 19~20), transfer-photos-iphone-to-windows-without-cable(위치 지우기 1줄), online-clipboard-for-files-and-images(2줄), extract-frame-from-video(글자 추출 1줄). 관련 글 목록 밖 문장은 고치지 않았다.
- 두 페이지는 서로 관련 글로 잇고, 기존 영어 가이드(transfer-photos, online-clipboard-for-files-and-images, extract-frame-from-video, edit-pdf-online)도 관련 글에 넣었다.
- sitemap(새 URL 2개, 허브·고친 기존 3개 lastmod 12-29), llms.txt, llms-full.txt(build-llms-full.mjs로 재생성).
- 두 페이지 모두 본문에서 /en/ 로 "online clipboard" 링크 1개. hreflang은 자기 자신 en 1줄만. GA 태그 없음(owner 결정).

## 라이브 확인 (2026-12-29, https://www.clipboardapp.org/en/, 앱 언어를 English로 바꿔서, 새 방 'photo-guide-test' 1개, 더미 파일만)
- 새 방: "+ New room" > 이름 입력 > "Create a new room". 방 표시 "Auto-encrypted room", "Only devices in this room can open it. No password needed", "Text and files kept 1 day", "5GB per file". 초대 창은 "Close"로 닫는다. "Choose files"로 올리면 토스트 "✓ 1 file(s) uploaded!".
- 더미 1(위치): Pillow로 만든 800x600 JPG(도형만, EXIF에 GPS, Make=DummyMaker, Model=DummyCam 1). 방 줄 "dummy-gps.jpg Locked Me 14.9 KB". 파일 ⋯ 메뉴: Edit / Copy image / Share / Convert to PDF / Share via QR code / Delete. Edit는 같은 화면 위 창으로 열리고 머리 "dummy-gps.jpg 800×600 · 15 KB", "Save ▾", "✕", 탭 Compress & Convert / Crop / Draw / Background / Location data / Mosaic / OCR / Document PDF.
- Location data 탭: 제목 "Location data", 줄 "Location (GPS) Found", "Camera Found", 안내 "Compressing, converting or pixelating also removes location data automatically", 버튼 "Remove location data". 좌표나 지도는 나오지 않는다. 누르면 토스트 "Removed", 패널에 체크와 "Removed", 창 머리에 "Modified". "Save ▾" 메뉴: "Upload to the room as a new file" / "Download". 올리면 "Uploaded as a new file: dummy-gps-edited.jpg", 토스트 "✓ 1 file(s) uploaded!", 방에 dummy-gps-edited.jpg 14.7 KB가 새로 생기고 원본은 14.9 KB 그대로. Download로 받은 dummy-gps-edited.jpg(15,098 B)를 Pillow로 읽으니 800x600 JPEG, getexif() 비어 있음, GPS IFD 비어 있음, Make·Model 없음. 원본 더미는 GPS 좌표와 Make·Model 있음(대조). 방에 올라간 사본은 내려받아 읽지 않았다.
- 더미 2(OCR): Pillow load_default(size=48)로 만든 1000x420 PNG, 영어 3줄("Meeting notes: May 14", "Buy 3 apples and 2 pears", "Call Anna at 5 pm"). 방 줄 "dummy-text.png 21.6 KB". OCR 탭: 언어 버튼 "한국어", "English"(영어 화면에서 English가 선택돼 있음). 카드 "Getting the text recognition tool · about 38 MB · one time only", 버튼 "Get". 누르면 "Downloading tools 10%", "Preparing 92%", "Looking for text", "Cancel". Get 뒤 약 7.6초에 줄 3개가 체크칸과 함께 나왔다(Mac, 도구 받는 시간 포함). 결과는 원문과 줄 단위로 일치. 안내 "Pick lines to use only those, or leave empty to use all", 버튼 "Copy all" / "Send to room". 2줄을 고르면 "Copy 2 lines" / "Send 2 lines to room"(1줄은 "Copy 1 lines"). Copy 뒤 "Copied to clipboard". "Send 2 lines to room" 뒤 방에 텍스트 항목("Buy 3 apples and 2 pears"로 시작, "Show more")이 생겼다.
- 폰 크기(390x844, iPhone UA, Mac Aside 탭 에뮬레이션): 파일 ⋯ 메뉴에 Edit가 있고, "Loading the editor… Fetching the file…" 뒤 같은 화면 위 창으로 열렸다. 아래 탭줄 Compress & Convert / Crop / Draw / Location data / Mosaic / OCR(Background, Document PDF 없음). OCR 탭에 같은 언어 버튼과 "Get" 카드(about 38 MB)가 보였고, 누르면 약 1.8초 만에 줄과 "Copy all" / "Send to room"이 나왔다. 실제 폰은 미시험. 앱 도움말(en.json edit3): "OCR (copying text from a photo) also works on a phone, just more slowly than on a PC", 사진 위치 정보 지우기는 PC와 폰 모두.
- 끝난 뒤: 방의 파일 3개와 텍스트 1개를 선택 삭제("Delete the selected items?" > Delete), 방에서 Leave room(확인창 "This only removes the room from this device. Other devices can keep using it"), 앱 언어 한국어 복원(user-locale=ko, 탭 이름 '같은 네트워크 / 전체 공유 / 내 방 7'), ~/Downloads의 받은 파일과 로컬 더미 삭제. 기존 방과 Everyone 탭은 열지 않았다.
- 쓰지 않은 것: 실제 폰 카메라 사진·HEIC·PNG·WEBP 위치 지우기, 촬영 시각 등 다른 태그, 방에 올라간 편집본 내려받아 검사, 여러 장 한꺼번에, 한글·혼합 문장 OCR, 실제 문서·영수증·손글씨·기울어진 사진, 인식 정확도 일반론, 붙여넣기 결과, 실제 폰, 빈 화면 'Edit a photo' 경로(다른 기기가 연결된 화면에서는 카드를 확인하지 못함), OCR 처리가 어디서 일어나는지, 속도·용량 한도 수치(화면에서 본 "5GB per file", "kept 1 day", "about 38 MB" 외), iPhone 공유 옵션·Live Text·Google Lens의 동작 검증(이름만 언급, 시험 안 했다고 적음), 경쟁사 수치.

## Constraints
금지어 규칙(ops/content-rules.json), 확인한 사실만 사용. 새 암호화 주장·P2P 주장·'최초' 주장 없음. em dash 없음. 게이트 파일·앱 코드 수정 없음. 새 외부 주소·script 태그(JSON-LD 외) 없음.

## Measure
intent 0071·0072와 같은 기준. 색인일부터 +7일·+28일에 GSC URL별 클릭·노출과 위 검색어별 순위를 본다.
- 성공(28일): 2개 페이지 합 노출 150 이상, 클릭 6 이상. 21일이 지나도 색인되지 않으면 그 자체를 결과로 적는다.
- Indexed: (색인 확인일 기록)

## Open questions
- "remove location from photo"와 "extract text from image"는 휴대폰 기본 기능과 대형 도구가 상위를 차지해, 롱테일(remove metadata before sending, ocr no sign up)만 받을 수 있다.
- 이 기기 모드 'Edit a photo' 경로는 이번에 확인하지 못했다. 다음 영어 화면 점검 때 빈 Same network 화면에서 확인할 수 있다.

## Result
- 2026-12-29: 로컬 커밋, 메인 검수 대기(push 안 함).
- 2026-12-29: 배포 af2a11f(auto/20261229-en-photo-guides 자동 머지), 라이브 200. 메인 검수: 앱 도움말 인용(edit3, privateHelper)을 en.json과 대조해 통과, 확인 못 한 경로(빈 화면 Edit a photo, 실제 폰, HEIC)는 미시험으로 적힘. 라이브 판정은 별도 하위 에이전트: canonical·noindex·내부 링크 10개씩 전부 200·금지어 없음('first'는 CSS 선택자)·GA 없음·허브·sitemap·들어오는 링크 3곳 pass. GSC 색인 요청 2건(둘 다 '등록되지 않음'에서 요청). 색인 확인 01-05 URL 검사(재요청 금지).
