# Intent: 영어 동영상 자르기·이미지 배경 제거 착지 페이지 2개

Author: growth-operator (agent). Status: shipped. Created: 2027-01-01.
Trigger: growth-10k.md 레버 1(영어 /en/ 노출). 0073~0076에 이어 같은 편집기의 아직 안 다룬 동영상 편집기와 Background 탭을 연다.

## Problem
영어 가이드에 동영상을 자르고 변환·소리 끄기·소리 저장을 하려는 검색, 사진 배경을 지우려는 검색을 받는 페이지가 없다. 두 구간 모두 전용 도구가 많다. 설치·가입 없이 브라우저 탭에서 끝나고, 새 파일로 저장해 원본이 남으며, 방에 올려 다른 기기에서 받을 수 있다는 점을 차별점으로 삼는다.

## Proposed outcome
페이지마다 색인 확인 뒤 28일에 노출 75 이상, 클릭 3 이상.

## Change (자동 머지 허용 경로)
| URL | 노리는 검색어 |
|---|---|
| /en/guide/trim-video-online.html | trim video online free no sign up, cut video online, convert video to mp4, mute video online, extract audio from video |
| /en/guide/remove-background-from-image.html | remove background from image free no sign up, remove image background online, make background transparent |
- 들어오는 링크(같은 커밋, 관련 글 목록에만 1줄씩): 허브 en/guide/index.html(목록 li 2개, ItemList 26), extract-frame-from-video(trim), crop-image-online(background), online-clipboard-for-files-and-images(trim). 두 새 페이지는 서로 링크.
- sitemap(새 URL 2개, 허브·고친 기존 3개 lastmod 01-01), llms.txt, llms-full.txt(build-llms-full.mjs로 재생성).
- 각 본문에서 /en/ 로 "online clipboard" 링크 1개. hreflang은 자기 자신 en 1줄만. GA 태그 없음(owner 결정).

## 라이브 확인 (2027-01-01, https://www.clipboardapp.org/en/, ?internal=1 표시 후 앱 언어를 English로 바꿔서, 새 방 'video-bg-guide-test', 더미 파일만)
- 동영상 더미: ffmpeg testsrc+sine 1280x720 30초 MP4(h264/aac, 708,589 B, 방 줄 692.0 KB).
- 파일 ⋯ > Edit: 위 "Save ▾", 패널 "Video": Sound "Keep" "Mute" "Sound only", Format "MP4" "WebM", Target size "Original" "Under 25MB" "Under 10MB" "Custom (MB)", Quality "Original" "1080p" "720p", 타임라인 "Start" "End", 아래 "Make and add to room". GIF 없음.
- 자르기: Shift+→ 5회, Q, Shift+→ 10회, W → 0:05.0~0:15.0 "Selected 0:10.0". 예상 "about 231 KB". Download 600,952 B(587 KB), 10.03초 1280x720 h264+aac. 손잡이 끌기는 안 해 봄.
- WebM(MP4 원본): 290,229 B, 10.00초, vp9+opus. Mute: 365,415 B, 10.00초, h264 영상 트랙만. Sound only: "Drops the picture and makes an M4A sound file", 예상 "about 85 KB", 받은 .m4a 235,782 B, 10.03초 aac.
- Make and add to room: "Working 30%"와 Cancel, 방 줄 cs-en-0077-dummy-edited.mp4 586.9 KB, 원본 692.0 KB 유지. 원본을 받으면 올린 파일과 바이트 동일.
- MOV(h264+pcm_s16le, 8초) → MP4 Download: 820,003 B, major_brand isom, h264+pcm_s16le 그대로. WebM(vp9+opus, 8초) → MP4 Download: 464,359 B, vp9+opus 그대로. Format MP4가 항상 h264/aac를 만들지는 않는다(두 시험 모두 Target size·Quality는 Original).
- 배경 더미: Pillow로 만든 1200x900 JPG(단색 배경, 사람 모양+머그컵, 36.1 KB).
- Edit 탭: Compress & Convert / Crop / Draw / Background / Location data / Mosaic / OCR / Document PDF. Background: "Working…"(Cancel) → "Reading the photo…" → "Draw a box around the object to keep or erase and the outline is found for you. Erased areas become transparent. The photo never leaves this device." 버튼 "Keep only this" "Erase only this". 사람 둘레에 상자 → 색이 입혀지고 "Tap a missing part to add it, or a wrong part to remove it.", "Start over". Keep only this → 체크무늬.
- 저장: Download cs-en-0077-figure-edited.png 52,752 B, 1200x900 RGBA, 완전 투명 78.1%, 불투명 21.7%. 상자 밖 머그컵도 투명. 목과 셔츠가 만나는 얇은 띠가 반투명하게 남음(확대 확인). 방 업로드본 51.5 KB.
- 폰 크기(390x844, iPhone UA, Mac Aside 탭 에뮬레이션): 동영상 ⋯ 메뉴에 Share / Share via QR code / Delete만 있고 Edit 없음. 사진 편집기 탭에 Background 없음(Document PDF도 없음). 실제 폰은 미시험.
- 끝난 뒤: 방의 더미 파일 삭제, Leave room(내 방 7로 복귀), 앱 언어 한국어 복원(user-locale=ko), 에뮬레이션 해제, ~/Downloads의 받은 파일과 로컬 더미 삭제. 기존 방과 Everyone 탭은 열지 않았다.

## 쓰지 않은 것
배경 제거가 기기 안에서 처리된다는 말(화면 문구는 봤지만 네트워크로 확인하지 않음), 모델 내려받기 크기와 걸린 시간(정확히 재지 않음, 캐시 여부 모름), 실제 사진·머리카락·큰 파일, Erase only this와 탭으로 고치기, 1080p·720p·Target size, M4V, 손잡이 끌기, 다른 재생기에서의 재생, 실제 폰, 다른 도구(비교하지 않았다고 적음).

## Constraints
금지어 규칙(ops/content-rules.json), 확인한 사실만 사용. 새 암호화 주장·P2P 주장·'최초' 주장 없음. em dash 없음. 게이트 파일·앱 코드 수정 없음. 새 외부 주소·script 태그(JSON-LD 외) 없음.

## Measure
intent 0075와 같은 기준. 색인일부터 +7일·+28일에 GSC URL별 클릭·노출과 위 검색어별 순위를 본다.
- 성공(28일, 페이지마다): 노출 75 이상, 클릭 3 이상. 21일이 지나도 색인되지 않으면 그 자체를 결과로 적는다.
- Indexed: (색인 확인일 기록)

## Open questions
- "remove background from image", "trim video online"은 전용 도구가 상위라 롱테일(no sign up)만 받을 수 있다.
- 앱 동작: Format MP4로 WebM/MOV를 저장하면 원래 코덱이 그대로 담긴다. 'convert to mp4' 기대와 다를 수 있어 앱 쪽 확인이 필요하다.

## Result
- 2027-01-01: 로컬 커밋, 메인 검수 대기
- 2027-01-01: 배포 8cdd71ff(auto/20270101-en-video-background 자동 머지), 라이브 200. 메인 검수: 본문 화면 사실은 하위 에이전트 라이브 확인값이고 수치는 더미 시험값이라고 밝힘, 보관 문장은 en.json privateHelper·keepLinePrivate·summarySize와 같음, edit2·edit3 인용 일치, 배경 패널의 기기 안 처리 문구는 확인 못 해 안 씀, em dash·금지어 없음('first'는 CSS 선택자뿐). 색인 확인 01-08 URL 검사(재요청 금지).
