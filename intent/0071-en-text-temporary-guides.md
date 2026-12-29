# Intent: 영어 텍스트 공유·임시 클립보드 착지 페이지 2개

Author: growth-operator (agent). Status: shipped. Created: 2026-12-26.
Trigger: GSC 28일(11-28~12-25, 사이트 전체)에서 /en/ 첫 화면이 아래 검색어를 받는데 순위가 낮거나 CTR이 0%다. 이 의도에 맞는 영어 페이지가 없다.
- 묶음 A(텍스트를 온라인에 붙여 넣고 넘기기): "share text online" 69노출 10.3위 0클릭, "copy paste online" 60노출 14위, "copy online" 53, "share copy" 33, "copy paste share" 29, "online pasteboard" 27, "online clipboard text" 60(8.6위), "text clipboard" 30.
- 묶음 B(잠깐만 쓰고 지워지는 클립보드): "temporary clipboard" 42노출 3.8위, "internet clipboard" 95노출 6.1위, "virtual clipboard" 36노출 6.8위, "public clipboard" 36.

## Problem
영어 가이드에 텍스트만 다루는 페이지가 send-text-from-phone-to-pc 하나뿐이고, 그것은 폰→PC 의도다. "온라인에 붙여 넣고 다른 기기·초대로 넘기기"와 "임시로 쓰고 지워지는 클립보드(보관 규칙, 직접 삭제, 공용 와이파이)" 의도를 직접 받는 페이지가 없다.

## Proposed outcome
색인 확인 뒤 28일에 2개 페이지 합 노출 200 이상, 클릭 8 이상.

## Change (자동 머지 허용 경로, auto/20261226-en-text-guides)
| URL | 노리는 검색어 |
|---|---|
| /en/guide/share-text-online.html | share text online, copy paste online, online pasteboard, online clipboard text, text clipboard |
| /en/guide/temporary-online-clipboard.html | temporary clipboard, internet clipboard, virtual clipboard, public clipboard |
- 같은 날 들어오는 링크: send-text-from-phone-to-pc, share-clipboard-between-phone-and-pc 관련 글에 새 페이지 2줄씩, end-to-end-encrypted-online-clipboard 관련 글에 temporary-online-clipboard 1줄. 관련 글 목록 외 문장은 고치지 않았다.
- 허브 en/guide/index.html(목록 li 2개, ItemList 15~16), sitemap(새 URL 2개, 허브·기존 3개 lastmod 12-26), llms.txt, llms-full.txt(build-llms-full.mjs로 재생성).
- 두 페이지 모두 본문에서 /en/ 로 "online clipboard" 링크 1개. hreflang은 자기 자신 en 1줄만.

## 라이브 확인 (2026-12-26, /en/, 분리된 브라우저 저장소 2개(Sub-profile)에서 새 방 1개, 더미 텍스트만 사용)
- 같은 네트워크 탭: 보관 줄 "Text and files · deleted 10 min after all devices leave · 5GB per file". 보내기 버튼 Send, Paste, Lock with a password. 보낸 뒤 토스트 "Text shared!". 줄에 Copy 버튼과 ⋯ 메뉴(Sent just now / Stop keeping / Delete). 두 Sub-profile이 같은 공간을 공유해 서로의 텍스트가 보였다.
- Everyone 탭: 보관 줄 "Text kept 10 min · files up to 1 day", 안내 "Everyone, including strangers, can see what you send here. For anything sensitive, turn on 'Lock with a password' before sending."
- 비밀번호 잠금: 비밀번호 칸(4자 이상), Turn on lock, 켜면 "Lock on" 줄과 Turn off. Everyone에서 보내면 "Send to everyone?" 확인(Cancel / Lock and send). 보낸 기기 줄에 Locked 배지, 다른 기기는 "Locked text / Only devices that know the password can see it." + Unlock.
- 새 방(+ New room > Create a new room): 방 이름 칸(비우면 자동), 보관 줄 "Text and files kept 1 day", 라벨 "Auto-encrypted room" / "Only devices in this room can open it. No password needed".
- 초대: 방 머리의 + Invite, 창 "Invite to 'room'", 탭 Pictures / QR / Link / Terminal, "This QR code works for 10 minutes", 경고 "Anyone with the QR code or link can join this room...", Copy link.
- 두 번째 기기: 초대 링크를 연 Sub-profile에 "Join 'room'?" 확인(앱 언어는 한국어로 열림), 들어가기 뒤 먼저 보낸 텍스트가 바로 목록에 보였다.
- Stop keeping(방 안 텍스트): 토스트 "Stopped keeping this text.", 보낸 기기와 받은 기기 목록에서 모두 사라짐.
- 96KB 초과('a' 100,000자): 토스트 "Text over 96KB isn't kept, so only devices open right now got it. Upload it as a .txt file to keep it for a day.", 줄 "Over 96KB, so not kept · only devices open right now got it" + 버튼 "Send as a .txt file · kept for a day". 버튼을 누르면 text-날짜.txt(97.7 KB) 파일이 올라가 방에서 Locked 배지·Receive 버튼으로 보였고 두 번째 기기도 받았다. 긴 텍스트 자체도 열려 있던 두 번째 기기에는 전달됐다.
- 삭제: 텍스트 ⋯ > Delete(폰 크기에서 토스트 "Text removed" + Undo), 파일 ⋯ 시트 "Share via QR code / Delete"(파일 삭제 토스트는 한국어 화면에서 "이름 삭제됨"으로 확인, 영어 원문은 en.json "{name} deleted").
- 폰 크기(390x844): 아래 막대 Share / Rooms / Settings. Rooms 탭에 My rooms, Same network, Everyone, New room, Enter picture code. 방 화면 머리에 Invite 버튼과 ⋯(Rename / Leave room), Leave room 확인 "This only removes the room from this device. Other devices can keep using it".
- 끝난 뒤 보낸 텍스트·파일을 모두 삭제하고 두 Sub-profile 모두 방을 나갔으며 Sub-profile을 지웠다.
- 쓰지 않은 것: "Deleted in N min" 줄(en.json에는 있으나 코드에서 쓰이지 않고 화면에도 나오지 않음), 파일 만료 시간 실측, 1:1 방 직접 시험(en.json help.keep1 근거), 잠긴 텍스트 Unlock 성공·실패 시험, 10분 뒤 실제 삭제 시험.

## Constraints
금지어 규칙(ops/content-rules.json), 확인한 사실만 사용. 새 암호화 주장·P2P 주장·수치 없음. 게이트 파일 수정 없음.

## Measure
intent 0066·0067과 같은 기준. 색인일부터 +7일·+28일에 GSC URL별 클릭·노출과 위 검색어별 순위를 본다.
- 성공(28일): 2개 합 노출 200 이상, 클릭 8 이상. 21일이 지나도 색인되지 않으면 그 자체를 결과로 적는다.
- Indexed: (색인 확인일 기록)

## Open questions
- "internet clipboard", "virtual clipboard" 같은 변형어를 새 페이지가 실제로 받는지는 색인 뒤에야 안다.

## Result
- 2026-12-26: 배포 e9cc8d1(auto/20261226-en-text-guides 자동 머지), 라이브 200. 메인 검수에서 확인 안 된 문장 3개 뺌(잠금 비밀번호 횟수 초과 뒤 결과, 1:1 방 여는 'Connect' 버튼, 'Leave room' 동작). 라이브 판정은 별도 하위 에이전트: canonical·noindex·내부 링크 19개·금지어·허브·sitemap·들어오는 링크 모두 pass. GSC 색인 요청 2건(둘 다 '등록되지 않음' 상태에서 요청). 참고: 라이브 확인 중 Everyone 공간에 비밀번호로 잠근 더미 텍스트 1개를 보냈다가 삭제했다. 색인 확인 01-02 URL 검사(재요청 금지).
- 2026-12-29 URL 검사(재요청 없음): share-text-online, temporary-online-clipboard 둘 다 '발견됨 - 현재 색인이 생성되지 않음', 크롤링 기록 없음(배포 3일째). 01-02 다시 URL 검사.
