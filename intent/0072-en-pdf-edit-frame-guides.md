# Intent: 영어 PDF 수정·영상 프레임 추출 착지 페이지 2개

Author: growth-operator (agent). Status: draft (로컬 커밋, 메인 검수 후 push). Created: 2026-12-27.
Trigger: growth-10k.md 12-27 행. 레버 1(영어 /en/ 노출)이 영어에서만 효과를 낸다. 한국어에는 같은 기능의 페이지가 있다(intent 0069 PDF 수정, 0070 영상 사진 추출). 영어에는 이 기능을 받는 페이지가 없다. 앱 기능은 #226(빈 화면에서 이 기기 파일 바로 편집, ⋯ 메뉴 맨 위 Edit), #227(큰 영상 열기), d6bc647(txt·md·csv 수정)로 바뀌었고, 영어 화면 문구를 다시 확인했다.

## Problem
영어 가이드 16개 중 파일을 고치는 기능(PDF 텍스트 수정, 영상 장면 저장)을 다루는 것이 없다. 이 의도의 검색어는 경쟁이 강한 일반 도구 페이지가 많지만, 설치·가입 없이 브라우저 안에서 끝나는 방식이라는 점이 이 페이지의 차별점이다.

## Proposed outcome
색인 확인 뒤 28일에 2개 페이지 합 노출 150 이상, 클릭 6 이상.

## Change (자동 머지 허용 경로, auto/20261227-en-feature-guides)
| URL | 노리는 검색어 |
|---|---|
| /en/guide/edit-pdf-online.html | edit pdf online, edit pdf text online free, edit pdf without software |
| /en/guide/extract-frame-from-video.html | extract frame from video, save a frame from video as image, video to image, screenshot from video |
- 같은 커밋에서 들어오는 링크: 허브 en/guide/index.html(목록 li 2개, ItemList 17~18), online-clipboard-for-files-and-images, send-large-files-free-no-sign-up(2개), hwp-to-pdf(PDF 페이지 1개)의 관련 글 목록. 관련 글 목록 밖 문장은 고치지 않았다.
- sitemap(새 URL 2개, 허브·고친 기존 3개 lastmod 12-27), llms.txt, llms-full.txt(build-llms-full.mjs로 재생성).
- 두 페이지 모두 본문에서 /en/ 로 "online clipboard" 링크 1개. hreflang은 자기 자신 en 1줄만. GA 태그 없음(owner 결정).

## 라이브 확인 (2026-12-27, https://www.clipboardapp.org/en/, 앱 언어를 English로 바꿔서, 새 방 'edit-guide-test' 1개, 더미 파일만)
- 빈 'Same network' 화면: 카드 "On your own? Edit a file first" / "Open it on this device and send it when it is ready", 버튼 "Edit a document HWP, Word, Excel, PowerPoint, PDF", "Edit a photo Shrink, blur, remove location data", "Edit a video Trim, convert, save a frame". 문서 버튼은 파일 선택창을 열고, 선택하면 같은 화면 위 창에 편집기가 열린다. 창 머리에 파일 이름, "Only on this device", "Save ▾", "Close".
- PDF 편집기: Home 탭의 "Edit PDF" 버튼을 누르면 Insert·Forms·Redact 탭이 생기고 "Edit Text", "Insert Page", "Rotate Page", "Delete Page", "Text Box", "Image", "Shape"가 보인다. "Edit Text" 뒤 글줄에 점선 상자, 줄을 눌러 "Total 120"을 "Total 150"으로 바꿨다. 이 기기 모드의 "Save ▾"는 "Upload to the room" / "Download". Download로 받은 dummy-invoice.pdf(49,443 B)에서 pdftotext가 "Dummy invoice 2026 / Total 150"을 냈다. 닫을 때 확인창 "You have unsaved changes. They will be lost if you close. Close anyway?"(다운로드 직후에도 떴다). 수정 뒤 글꼴 칸에 편집기 자체 글꼴 이름(FZShuTi)이 보였다.
- 방 파일(PDF 10.0 KB): 새 방(+ New room > 이름 입력 > Create a new room, "Auto-encrypted room", "Text and files kept 1 day"), Choose files, 토스트 "✓ 1 file(s) uploaded!". 파일 ⋯ 메뉴: Edit / Share / Share via QR code / Delete. PC에서 Edit는 새 탭(office.clipboardapp.org)으로 열리고 원래 탭에 "The editor is open in a new tab", "Edit in the editor tab and save (Ctrl+S or File > Save) to replace the original in this room. Keep this tab open.", 버튼 "Go to the editor tab". 편집기 탭에서 저장 아이콘으로 저장하면 원래 탭에 "Saved: dummy-invoice.pdf", 방 파일은 48.3 KB로 바뀌었다. 원래 탭 "Save ▾": "Save (overwrite original)" / "Save to room as…" / "Download". 방 줄의 Receive로 받은 PDF에서 "Total 150" 추출 확인.
- 폰: 390x844 + iPhone UA(Mac Aside 탭 에뮬레이션)에서 파일 ⋯ 메뉴에 Edit가 있고, 눌러 "Loading the editor… The first time takes a while" 뒤 같은 화면 위 창에 PDF가 보였다. 도구줄 없이 "Save ▾"와 닫기만 있고 글자를 눌러 입력해도 바뀌지 않았다(not_changed). 폭만 줄인(UA는 데스크톱) 창에서는 팝업 편집기가 좁은 화면에 열려 More 안에 Edit Text가 있었고 편집 상태에 들어갔지만, 실제 폰 경로가 아니라서 페이지에 쓰지 않았다. 페이지는 'PC 브라우저 기준'으로 쓰고 폰은 "보기만 됨, 실제 폰 미시험"으로 적었다.
- 영상(640x360, 25fps, 5초, MP4 33.2 KB, ffmpeg testsrc): 방 파일 ⋯ > Edit는 새 탭이 아니라 같은 화면 위 창("Loading the editor…" "Fetching the file…")으로 열린다. 머리 "dummy.mp4 640×360 · 0:05.0 · 33 KB", 버튼 "Play", "Previous frame", "Next frame", "Save this frame as a photo"(단축키 F), 위치 "0:00.0 / 0:05.0", 단축키 줄 "Shortcuts: Space play · ←/→ 1 frame · F save this frame as a photo · Shift+←/→ 1 s · ↑/↓ to start/end · Q trim left · W trim right · Ctrl/⌘+Z undo · Ctrl/⌘+S save", 오른쪽 패널 Format MP4/WebM, Target size, Quality, "Make and add to room".
- 방에서 Next frame 5번(0:00.2) 뒤 저장: 버튼 "Saving…"(비활성), 방 목록 "In progress (1)"에 "dummy_00-00.200.png 0%", "Locking 0%Uploading 0%", 2초 안에 새 줄 "dummy_00-00.200.png Locked Me 53.9 KB", 편집기에 "Added to the room dummy_00-00.200.png 640×360 · 54 KB", 토스트 "✓ 1 file(s) uploaded!". 방의 mp4는 33.2 KB 그대로. Receive로 받은 PNG는 640 x 360, 8-bit RGBA, 55,227 B.
- 이 기기 모드(Edit a video): Next frame 3번 뒤 저장하면 파일 선택 없이 바로 브라우저 다운로드가 일어나고 카드 "Downloaded dummy_00-00.120.png 640×360 · 54 KB"가 편집기에 떴다.
- 끝난 뒤: 방의 PDF·mp4·png를 모두 삭제하고(토스트 "✓ dummy-invoice.pdf deleted", "✓ dummy_00-00.200.png deleted"), 방 'edit-guide-test'에서 Leave room(확인창 "This only removes the room from this device. Other devices can keep using it"), 앱 언어를 한국어로 되돌렸고, 내려받은 파일·로컬 더미를 지웠다. 기존 방과 Everyone 탭은 열지 않았다.
- 쓰지 않은 것: 스캔·암호 PDF, 큰·여러 쪽 PDF, 한글 글자 PDF, "Save to room as…" 결과, 실제 폰, 영상 폰 편집(en.json의 "Video editing works on a computer"만 인용), 큰 해상도·긴 영상, mov·webm·m4v, 같은 장면 연속 저장, #227의 500MB 이상 영상(코드·커밋 메시지 근거뿐), 속도·용량 한도 수치(화면에서 본 "5GB per file", "kept 1 day" 외).

## Constraints
금지어 규칙(ops/content-rules.json), 확인한 사실만 사용. 새 암호화 주장·P2P 주장·수치 없음. em dash 없음. 게이트 파일·앱 코드 수정 없음.

## Measure
intent 0071과 같은 기준. 색인일부터 +7일·+28일에 GSC URL별 클릭·노출과 위 검색어별 순위를 본다.
- 성공(28일): 2개 합 노출 150 이상, 클릭 6 이상. 21일이 지나도 색인되지 않으면 그 자체를 결과로 적는다.
- Indexed: (색인 확인일 기록)

## Open questions
- 영어권에서 "edit pdf online" 계열은 대형 도구가 상위를 차지해, 이 페이지가 롱테일(without software, edit pdf text)만 받을 수 있다.

## Result
- 2026-12-27: 배포 0a459b7(auto/20261227-en-feature-guides 자동 머지), 라이브 200. 메인 검수: 사실 문장은 라이브 영어 화면·en.json(edit2, videoPc)과 대조해 통과, 폰 PDF 편집은 폰 크기 시험에서 글자가 바뀌지 않아 'PC 브라우저 기준'으로 씀. 라이브 판정은 별도 하위 에이전트: canonical·noindex·내부 링크 9개씩 전부 200·허브·sitemap·들어오는 링크 5줄 pass. 금지어 검사에 걸린 'first'는 화면 라벨 인용 "On your own? Edit a file first"와 CSS 선택자라 '최초' 주장이 아님 → pass. GSC 색인 요청 2건(둘 다 'URL이 Google에 등록되어 있지 않음'에서 요청). 시험 파일·결과 파일은 지우고 시험 방은 나갔다. 색인 확인 01-03 URL 검사(재요청 금지).
- 관찰(owner 참고): 이 기기 모드에서 Download로 저장한 직후에도 닫을 때 'You have unsaved changes' 확인창이 뜬다(12-24 한국어 화면의 '변경됨' 표시 잔류와 같은 계열로 보임, 추정).
