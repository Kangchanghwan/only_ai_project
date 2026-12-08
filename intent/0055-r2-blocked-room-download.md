# Intent 0055: R2 직접 접속이 막힌 망에서 방(자동 암호화) 파일 받기·수정 실패

Author: growth-operator (agent). Status: shipped (PR #181 머지 7f39148, 백엔드 재배포 12-08 12:4x KST). Created: 2026-12-08.

## Problem
2026-12-08 09:40 KST, 루틴이 도는 맥의 망(학교 망으로 추정)에서 *.r2.cloudflarestorage.com 직접 접속이 ERR_SSL_PROTOCOL_ERROR로 막혀 있었다.
#180(12-07)으로 업로드는 서버 프록시로, 같은 네트워크·전체 공유의 다운로드는 공개 store 도메인으로 폴백되어 정상이었다.
하지만 방에 올린 파일(방은 자동 암호화 = locked 경로)은 폴백이 없다.
- 방 파일 '받기': 서비스 워커 경로 `/__locked/<id>`가 502 (SW가 잠금 버킷 presigned URL을 못 가져옴).
- 방 파일 ⋯ '수정': 편집기에 "파일을 불러오지 못했습니다." (요청 `clipboard-share-locked.<account>.r2.cloudflarestorage.com/...` net::ERR_SSL_PROTOCOL_ERROR). 두 번째 시도는 'Initializing converter …'에서 90초 넘게 멈춤.
- 같은 망, 같은 브라우저에서 '같은 네트워크' 탭에 올린 같은 docx는 '수정'이 열리고(처음 약 60초) 저장까지 됐다.
코드: `frontend/src/services/lockedDownloader.js` prepareLockedEntry → `r2Service.lockedUnlock()`의 `res.url`(presigned)을 그대로 쓰고 `isR2DirectBlocked()`를 보지 않는다. `editRoom.getBytes`의 locked 분기도 같은 경로.

## Why it matters
다른 네트워크는 방을 쓰라고 가이드 전체(0046 17·18차 포함)와 홈 FAQ가 안내한다. 학교·회사처럼 R2가 막힌 망에서는 방에서 받기가 통째로 안 된다. 12-07 #180이 노린 학교 망 사용자가 방에서는 여전히 막힌다.

## Proposed outcome (owner 결정)
잠금 객체도 우리 도메인 경유로 받을 수 있게 한다. 예: 백엔드에 잠금 객체 GET 프록시(암호문이라 서버가 내용을 볼 수 없음, 룸 토큰·unlock 증명 검사)를 두고, `isR2DirectBlocked()`이면 `res.url` 대신 그 경로를 쓴다. 받기 직전 presigned fetch가 네트워크 오류면 플래그를 켜고 한 번 재시도.

## Measure
수정 뒤 같은 망에서 방 파일 받기·수정 성공, GA4 store_fallback(reason r2_blocked)와 edit_open 실패 비율.

## Change (12-08, owner 지시로 구현)
- 백엔드: unlock 응답에 `proxyPath`(60초, roomId·id·만료 HMAC 서명, 비밀번호 확인값 없음) 추가. `GET /api/r2/locked/file/:roomId/:id?exp&sig`가 잠금 버킷 암호문을 그대로 흘려보낸다(서버는 내용 못 봄). 동시 16·IP당 4, 60초 무응답이면 끊음.
- 프론트: 차단 플래그가 켜진 세션은 처음부터 우리 도메인 경로로, 아니면 presigned로 받다가 네트워크 오류면 플래그를 켜고 우리 도메인 경로로 한 번 재시도. 적용 경로: 받기(서비스워커 스트리밍·저장 창·메모리), 방 파일 '수정'(editRoom), 여러 파일 ZIP(서비스워커·메모리), QR·링크로 연 잠금 파일.
- 배포 순서 무관: 옛 서버면 proxyPath가 없어 지금과 같고, 옛 프론트는 proxyPath를 무시한다. **백엔드 재배포가 있어야 우회가 동작한다.**

## Shipped (12-08)
- owner "머지하고 배포해" → PR #181 squash 머지(7f39148), rsd 서버 `git pull --ff-only` + `docker compose build/up -d backend` → healthy. 새 경로에 가짜 서명 요청 시 403 PROXY_LINK_INVALID 응답 확인, 라이브 sw.js에 LOCK_DOWNLOAD_NETWORK 반영 확인.
- 같은 차단망(R2 TLS 거절 지속)에서 라이브 확인: 새 방에 더미 docx(36,621B) 업로드 → 차단 플래그 지우고 새로고침 → '받기': `/__locked` 첫 시도 502 → 자동 재시도 200, 받은 파일 SHA-1이 원본과 같음, 플래그 켜짐. ⋯ '수정': `/api/r2/locked/file/...` 200으로 편집기에 문서 내용 표시. 시험 파일 삭제·방 나감.
- 다음 측정: 7일 뒤(12-15) GA4 edit_open·file_download 추이와 서버 로그의 프록시 받기 건수.
