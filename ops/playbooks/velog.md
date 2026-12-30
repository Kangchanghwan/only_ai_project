# velog 개발기 (매주 목요일)

자동 발행. 시리즈 진행 상황은 루틴 메모리와 ops/reports 에 기록하고, velog.io/@ch_kang/posts 에서 중복을 확인한다.
지어낸 에피소드는 쓰지 않는다.

코드 사실은 반드시 origin/master 기준으로 직접 읽어 확인하고(git CLI가 막혀 있으면 https://raw.githubusercontent.com/Kangchanghwan/only_ai_project/master/<path> 를 fetch), 실제 코드 조각을 짧게 인용하세요. 추측한 구현 내용은 쓰지 마세요. 커밋/PR 맥락은 git log 또는 GitHub 커밋 페이지에서 확인하세요.

현재 제품 사실 요약 (2026-10-01, PR #35~#46 반영. 글에 쓰기 전 코드로 재확인): 파일당 5GB/방 10GB/IP당 하루 20GB, 100MB 이하 R2 단일 PUT presigned(배치 presign, 동시 3개) — 1MB 미만 서버 경유(`/api/r2/upload`, r2Service.js `uploadDirect`)는 코드만 있고 프론트에서 호출하지 않음(2026-10-15 확인, "3단"이라고 쓰지 말 것), 초과는 64MiB 멀티파트 + 이어올리기, 업로드 취소, 룸 토큰(X-Room-Token) 인증, 동물+형용사 기기 이름표, P2P는 연결 가능성 측정(probe)만 있고 실제 전송은 R2 경유, 반응형 레이아웃(760/1040/1100px), 파일 최대 약 1일 보관, 21개 로케일. 예전 "최대 100MB", "480px 폰 프레임" 서술은 과거형으로만 쓸 것.

톤: 개발기, 반말, 솔직하고 짧은 문장. 계정 velog @ch_kang (CokeBear). AI(Claude Code)로 만들었다는 언급 허용. "왜 이렇게 바꿨나 → 어떻게 → 뭐가 아직 아쉬운가" 흐름 권장. 마지막에 https://www.clipboardapp.org 링크와 "써보고 피드백 달라"는 한 줄(사이트 하단 "건의하기"도 언급 가능). 지어낸 에피소드는 쓰지 않는다.

잠금 캠페인 (2026-10-15 owner 지시, ops/playbooks/lock-campaign.md): 다음 목요일(10-22) 편은 아래 L편으로 앞당기고, 기존 3편부터는 한 주씩 민다.
- L편 (발행 2026-10-22: https://velog.io/@ch_kang/브라우저-파일-암호화-Web-Crypto-AES-GCM으로-파일-잠그기-온라인-클립보드-개발기 / DEV.to https://dev.to/kangchanghwan/locking-files-in-the-browser-with-web-crypto-pbkdf2-hkdf-and-1-mib-aes-gcm-records-4d50 ). 시리즈 3번(멀티파트·이어올리기)은 10-29 발행, 다음 목요일(11-05)은 4번(룸 토큰). 내용: 브라우저에서 파일 잠그기 — PBKDF2 60만 회 → HKDF로 encKey·verifier, 파일마다 랜덤 키를 감싸 메타데이터에, 1MiB 레코드 AES-GCM 스트리밍, 서비스워커로 받으면서 풀기, 비밀번호 확인값 단위 시도 제한, 삭제 증명(업로더 삭제 키), QR 링크는 `#` 뒤에 파일 키만(비밀번호·encKey는 넣지 않음). 코드: frontend/src/utils/lockCrypto.js, services/lockedUploader.js, services/lockedDownloader.js, utils/lockedLink.js, public/sw.js, backend/src/routes/locked.ts, utils/unlockLimiter.ts. PR #52~#55와 docs/superpowers/specs/2026-10-13-password-lock-design.md 참고.
- "아직 아쉬운 점"에 반드시: 기기 정보는 잠기지 않음(텍스트는 10-26부터 잠금 대상, 잠그지 않은 텍스트는 평문으로 보관된다(같은 네트워크는 기기가 방에 있는 동안 최대 1일, 모두 나가면 10분 뒤 삭제 / 전체 공유는 10분)), 웹 암호화는 서버가 내려주는 JS를 믿어야 한다는 한계, QR 확인값이 비밀번호 단위라 같은 비밀번호의 다른 파일 암호문 접근·삭제 요청은 가능, 시도 횟수가 서버 메모리라 재시작 시 초기화.
- 제목 키워드 예: "Web Crypto AES-GCM", "브라우저 파일 암호화", "URL fragment". "종단간 암호화"는 content-rules 금지 문구가 풀린 뒤에만, 한정어와 함께.

시리즈 순서 (루틴 메모리에 몇 편까지 썼는지 기록, velog 목록에서 중복 확인):
1. 로그인 없이 "같은 와이파이"만으로 방을 만드는 법 - IP 해시 룸 설계 (backend/src/utils/clientIp.ts: HMAC-SHA256(secret, normalized IP) 앞 12자리, IPv6 /64 그룹, CF-Connecting-IP → X-Forwarded-For → socket 순서). 이미 초안 있음(루틴 메모리 경로), 미발행이면 이것부터 다듬어 발행.
2. (발행 2026-10-15) 업로드 경로 정리: 3단인 줄 알았는데 2단 — 1MB 서버 경유는 호출 없음, presigned 단일 PUT + 배치 presign, 100MB 멀티파트 경계. https://velog.io/@ch_kang/Cloudflare-R2-presigned-URL-업로드-경로-정리-3단인-줄-알았는데-2단이었다-온라인-클립보드-개발기 / DEV.to https://dev.to/kangchanghwan/my-three-tier-upload-path-had-two-tiers-presigned-r2-puts-batch-signing-and-an-endpoint-3i21
3. (발행 2026-10-29: https://velog.io/@ch_kang/100MB-한도를-5GB로-Cloudflare-R2-멀티파트-업로드multipart-upload와-이어올리기-업로드-취소-온라인-클립보드-개발기 / DEV.to https://dev.to/kangchanghwan/from-a-100-mb-cap-to-5-gb-cloudflare-r2-multipart-upload-with-resume-and-cancel-in-the-browser-1kd2) 100MB 한도를 5GB로: R2 멀티파트·이어올리기·업로드 취소 (frontend/src/services/multipartUploader.js 64MiB 파트, 동시 4/모바일 2, 재시도·재서명·오프라인 일시정지·localStorage 재개; backend/src/routes/multipart.ts, utils/multipartStore.ts, utils/dailyQuota.ts IP 일일 한도, 룸 정리 시 진행 중 멀티파트 abort)
4. (발행 2026-11-05: https://velog.io/@ch_kang/roomId%EB%A7%8C%EC%9C%BC%EB%A1%9C-%ED%8C%8C%EC%9D%BC-%EB%AA%A9%EB%A1%9D-%EC%A1%B0%ED%9A%8C%EC%82%AD%EC%A0%9C%EA%B0%80-%EB%90%98%EB%8D%98-API%EC%97%90-HMAC-%EB%A3%B8-%ED%86%A0%ED%81%B0-%EB%B6%99%EC%9D%B4%EA%B8%B0-Socket.IO-%EC%9D%B8%EC%A6%9D-%EC%98%A8%EB%9D%BC%EC%9D%B8-%ED%81%B4%EB%A6%BD%EB%B3%B4%EB%93%9C-%EA%B0%9C%EB%B0%9C%EA%B8%B0 / DEV.to https://dev.to/kangchanghwan/knowing-the-roomid-was-enough-to-list-and-delete-files-adding-hmac-room-tokens-to-a-socketio-app-3fkp) roomId만 알면 남의 방 목록이 보였다: 룸 토큰 도입기 (backend/src/utils/roomToken.ts, middleware/roomAuth.ts, ROOM_TOKEN_ENFORCE=false "보고 전용" 모드로 단계적 적용, frontend/src/services/roomTokenStore.js)
5. (다음 차례, 2026-11-12) 로그인 없이 기기 구분하기: 동물+형용사 이름표 (backend/src/utils/identity.ts 할당·다시 뽑기·보낸 사람 스탬핑, frontend MyIdentity.vue / DeviceList.vue, Fluent Emoji SVG 24종 MIT)
6. P2P로 갈까? WebRTC 연결 가능성부터 재봤다 (frontend/src/services/p2pProbe.js, p2p:signal 중계, GA4 p2p_probe). 실제 전송은 아직 P2P가 아님을 분명히 쓰고, 측정 데이터는 GA4에서 확인 가능할 때만 인용.
7. 480px 폰 프레임을 버리고 반응형으로 (760/1040px, 1100px 좌측 기기 패널, 44px hit area, 받은 파일·텍스트 UI 개편)
8. PWA Web Share Target으로 갤럭시 공유 시트에 넣기
9. Claude Code로 하루에 PR 여러 개 머지한 날: 2026-10-01 PR #36~#46 (.claude/ 디렉터리, 기능 브랜치 → PR → 머지 흐름, 실제로 뭘 시켰고 뭘 손봤나). PR 개수·순서는 git log로 확인 후 기재.
10. 21개 언어 i18n을 혼자 관리하는 방법 (frontend/src/i18n/i18n.test.js, 코드의 t() 키 존재 검사 테스트, fallbackLocale en, 하드코딩 한국어 i18n 이관)
11 이후: 최근 머지된 PR 중 글감이 될 만한 것.
- (발행 2026-11-19, e2ee 캠페인 편, owner 승인 초안) 그림 4개로 방 열쇠 넘기기: 브라우저에서 SPAKE2(RFC 9382) 구현기: https://velog.io/@ch_kang/그림-4개로-방-열쇠-넘기기-브라우저에서-SPAKE2RFC-9382-구현기-온라인-클립보드-개발기 / DEV.to https://dev.to/kangchanghwan/passing-a-room-key-with-4-pictures-implementing-spake2-rfc-9382-in-the-browser-ah9

- (발행 2026-12-03, 12월 새 기능 편) 화면 없는 리눅스 터미널에서 브라우저 방으로: 웹 코드를 그대로 번들한 CLI와 MCP 서버: https://velog.io/@ch_kang/화면-없는-리눅스-터미널에서-브라우저-방으로-웹-코드를-그대로-번들한-CLI와-MCP-서버-온라인-클립보드-개발기 / DEV.to https://dev.to/kangchanghwan/from-a-headless-linux-server-to-a-browser-room-a-terminal-cli-and-mcp-server-bundled-from-my-web-39ep
- (발행 2026-12-10, 실제 장애 편) Cloudflare R2 직접 접속이 막혔을 때 presigned URL 폴백 만들기 (ERR_SSL_PROTOCOL_ERROR): PR #180·#181·#182, 12-08 차단망 사건: https://velog.io/@ch_kang/Cloudflare-R2-직접-접속이-막혔을-때-presigned-URL-폴백-만들기-ERRSSLPROTOCOLERROR-온라인-클립보드-개발기 / DEV.to https://dev.to/kangchanghwan/when-cloudflare-r2-is-blocked-on-a-network-building-a-fallback-for-presigned-urls-3g85

- (발행 2026-12-17, 12-16 새 기능 편) WebMCP로 웹앱 기능을 AI 에이전트 도구로 내놓기: origin trial 등록과 iframe을 새 탭으로 바꾼 이유 (#199~#203): https://velog.io/@ch_kang/WebMCP%EB%A1%9C-%EC%9B%B9%EC%95%B1-%EA%B8%B0%EB%8A%A5%EC%9D%84-AI-%EC%97%90%EC%9D%B4%EC%A0%84%ED%8A%B8-%EB%8F%84%EA%B5%AC%EB%A1%9C-%EB%82%B4%EB%86%93%EA%B8%B0-origin-trial-%EB%93%B1%EB%A1%9D%EA%B3%BC-iframe%EC%9D%84-%EC%83%88-%ED%83%AD%EC%9C%BC%EB%A1%9C-%EB%B0%94%EA%BE%BC-%EC%9D%B4%EC%9C%A0-%EC%98%A8%EB%9D%BC%EC%9D%B8-%ED%81%B4%EB%A6%BD%EB%B3%B4%EB%93%9C-%EA%B0%9C%EB%B0%9C%EA%B8%B0 / DEV.to https://dev.to/kangchanghwan/exposing-a-web-app-as-webmcp-tools-for-ai-agents-origin-trial-setup-and-why-we-moved-an-editor-out-3pcm

- (발행 2026-12-31, 12-22 개인정보 수정 편) GA4 page_location과 로그 마스킹으로 개인정보 덜 남기기 (b4322893 GA # 뒤 제거, a95395a9 logRedact, #218 광고 식별자 끔): https://velog.io/@ch_kang/GA4-pagelocation%EA%B3%BC-%EB%A1%9C%EA%B7%B8-%EB%A7%88%EC%8A%A4%ED%82%B9%EC%9C%BC%EB%A1%9C-%EA%B0%9C%EC%9D%B8%EC%A0%95%EB%B3%B4-%EB%8D%9C-%EB%82%A8%EA%B8%B0%EA%B8%B0-%EC%98%A8%EB%9D%BC%EC%9D%B8-%ED%81%B4%EB%A6%BD%EB%B3%B4%EB%93%9C-%EA%B0%9C%EB%B0%9C%EA%B8%B0 / DEV.to https://dev.to/kangchanghwan/keeping-less-the-ga4-pagelocation-fragment-and-log-masking-in-a-no-login-clipboard-app-5f9g

## 작성과 발행
- 제목에 구글 검색 키워드 포함 (예: "온라인 클립보드", "Socket.IO", "Cloudflare R2 multipart upload", "presigned URL", "WebRTC", "이어올리기"), 태그 5~8개, 150자 요약.
- 이 하네스 자체(intent.md, 자동 머지 게이트, 지표 밴드, 일일 루프)도 시리즈 소재다. "AI 에이전트가 내 사이드 프로젝트를 운영한다" 편을 4주 운영 데이터가 쌓인 뒤 쓴다.
- 발행: velog 에디터 절차(CodeMirror setValue, 태그 입력, 출간하기 → 요약 → 전체 공개 → 출간하기). URL을 리포트에 기록.
