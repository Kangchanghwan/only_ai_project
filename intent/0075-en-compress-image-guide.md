# Intent: 영어 이미지 용량 줄이기·형식 변환 착지 페이지 1개

Author: growth-operator (agent). Status: draft (로컬 커밋, 메인 검수 후 push). Created: 2026-12-30.
Trigger: growth-10k.md 레버 1(영어 /en/ 노출). 한국어에는 같은 기능의 페이지가 있다(photo-size-reduce). 영어에는 압축·변환을 받는 페이지가 없다. 0073(위치 지우기·글자 추출), 0074(모자이크)에 이어 같은 사진 편집기의 Compress & Convert 탭을 연다.

## Problem
영어 가이드에 사진 용량을 줄이거나 WEBP로 바꾸려는 검색을 받는 페이지가 없다. 이 구간은 전용 압축 도구가 많다. 설치·가입 없이 브라우저 탭에서 끝나고, 결과 크기를 화면에서 보고 새 파일로 저장해 원본이 남으며, 방에 올려 다른 기기에서 받을 수 있다는 점을 차별점으로 삼는다.

## Proposed outcome
색인 확인 뒤 28일에 노출 75 이상, 클릭 3 이상.

## Change (자동 머지 허용 경로, auto/20261230-en-compress-image)
| URL | 노리는 검색어 |
|---|---|
| /en/guide/compress-image-online.html | compress image online free no sign up, reduce photo size, compress jpg, convert image to webp, reduce image size before sending |
- 들어오는 링크(같은 커밋, 관련 글 목록에만): 허브 en/guide/index.html(목록 li 1개, ItemList 22), blur-face-in-photo, remove-location-from-photo, online-clipboard-for-files-and-images(각 1줄). 관련 글 목록 밖 문장은 고치지 않았다.
- sitemap(새 URL 1개, 허브·고친 기존 3개 lastmod 12-30), llms.txt, llms-full.txt(build-llms-full.mjs로 재생성).
- 본문에서 /en/ 로 "online clipboard" 링크 1개. hreflang은 자기 자신 en 1줄만. GA 태그 없음(owner 결정).

## 라이브 확인 (2026-12-30, https://www.clipboardapp.org/en/, ?internal=1 표시 후 앱 언어를 English로 바꿔서, 새 방 'compress-guide-test' 1개, 더미 파일만)
- 더미: Pillow로 만든 3000x2000 JPG(그라데이션·노이즈·원, 품질 95, 2,837,706 B, 가짜 GPS·Make·Model EXIF)와 800x600 PNG(색 사각형, 4,600 B). 방 줄 "2.7 MB", "4.5 KB".
- 사진 ⋯ > Edit: 첫 탭이 "Compress & Convert". "Output format": JPG, PNG, WEBP, AVIF, GIF, BMP, TIFF, ICO. "Target size": Original, "50% · ~1.35MB", "30% · ~831KB", "Under 1MB", "Under 500KB", Custom(4 KB PNG에는 Under 항목 없음). "Long side": Original, 2048px, 1280px. JPG·WEBP에는 "Advanced"(품질 슬라이더 1~100, "Quality 92 · Auto").
- Apply 버튼은 없다. 고르면 "Converting to JPG" 뒤 "2.71 MB → 499 KB" "-82%"와 미리보기 "Original / Result" 비교가 나오고 창 머리에 "Modified".
- Under 500KB: 품질 70 · Auto. "Upload to the room as a new file" → 방에 compress-test-photo-edited.jpg 498.6 KB, 원본 2.7 MB 그대로. Download 510,591 B, 3000x2000 JPEG, EXIF·GPS 비어 있음(Pillow).
- Target Original + 1280px: "2.71 MB → 461 KB" "-83%". Download 472,060 B, 1280x853 JPEG, EXIF 비어 있음.
- PNG → WEBP: "4 KB → 4 KB" "-19%". Download compress-test-chart-edited.webp 3,740 B, 800x600 WEBP. 방에 올린 사본 3.7 KB, 원본 4.5 KB 그대로.
- 폰 크기(390x844, iPhone UA, Mac Aside 탭 에뮬레이션): 편집기 탭 Compress & Convert / Crop / Draw / Location data / Mosaic / OCR. 형식·목표 크기·긴 변·Save ▾ 있음. 변환·저장은 안 했고 실제 폰은 미시험. 앱 도움말(en.json help.edit3): 압축·변환은 PC와 폰 모두.
- 끝난 뒤: 방의 더미 파일 4개 선택 삭제("Delete the selected files?" > Delete), Leave room, 앱 언어 한국어 복원(user-locale=ko, 탭 '같은 네트워크 / 전체 공유 / 내 방 7'), ~/Downloads의 받은 파일 3개와 로컬 더미 삭제. 기존 방과 Everyone 탭은 열지 않았다.

## 쓰지 않은 것
실제 카메라 사진, HEIC, 큰 사진, 여러 장 한꺼번에, Custom·2048px, 품질 슬라이더 직접 조작, AVIF·GIF·BMP·TIFF·ICO 출력, 투명 PNG, 방에 올라간 사본 검사, 처리가 어디서 일어나는지, 실제 폰, 빈 화면 'Edit a photo' 경로, TinyPNG·Squoosh(이름만 언급, 시험 안 했다고 적음), 일반적인 압축률.

## Constraints
금지어 규칙(ops/content-rules.json), 확인한 사실만 사용. 새 암호화 주장·P2P 주장·'최초' 주장 없음. em dash 없음. 게이트 파일·앱 코드 수정 없음. 새 외부 주소·script 태그(JSON-LD 외) 없음.

## Measure
intent 0071·0073과 같은 기준. 색인일부터 +7일·+28일에 GSC URL별 클릭·노출과 위 검색어별 순위를 본다.
- 성공(28일): 노출 75 이상, 클릭 3 이상. 21일이 지나도 색인되지 않으면 그 자체를 결과로 적는다.
- Indexed: (색인 확인일 기록)

## Open questions
- "compress image online", "compress jpg"는 전용 도구가 상위라 롱테일(no sign up, before sending)만 받을 수 있다.
- 실제 사진에서 목표 크기를 골랐을 때 화질이 어느 정도인지는 모른다.

## Result
- 2026-12-30: 로컬 커밋, 메인 검수 대기(push 안 함).
- 2026-12-30: 배포 763563c(auto/20261230-en-compress-image 자동 머지 10:46), 라이브 200(10:47). 메인 검수: 수치는 모두 더미 2개의 시험값이라고 밝힘(2.71 MB → 499 KB, 1280px 461 KB, PNG 4,600 B → WEBP 3,740 B), 화면 표시 499 KB와 받은 파일 510,591 B(498.6 KiB)는 같은 값, 금지어·em dash 없음. 색인 확인 01-06 URL 검사(재요청 금지).
- 2026-12-30: 라이브 판정은 별도 하위 에이전트(Haiku) pass: 200·canonical 자기 URL·noindex 없음·GA 없음·em dash와 금지어 없음·내부 링크 전부 200·허브·sitemap·remove-location-from-photo 들어오는 링크 확인. GSC 색인 요청 1건('Google에 아직 알려지지 않은 URL'에서 요청).
