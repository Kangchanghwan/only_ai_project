---
name: cs-security
description: Clipboard Share 보안·인프라 확정 지식. 서버, 인증, R2, 저장 데이터 변경을 검토할 때 쓴다.
---
# 보안 확정 지식
## 구조
- api.clipboardapp.org → Cloudflare Tunnel `clipboard-api` → 컨테이너 `clipboard-tunnel` → 백엔드 127.0.0.1:13001. 원본 직접 접근과 CF-Connecting-IP 위조는 막혀 있다. UptimeRobot이 /health를 5분마다 본다.
- IP별 방 = HMAC-SHA256(secret, 정규화 IP) 앞 12hex, IPv6는 /64. IP 순서: CF-Connecting-IP → X-Forwarded-For → 소켓.
- 방 토큰(X-Room-Token), 1:1 방 `prv-<24hex>` + 30일 티켓, 그림 4개 SAS.
- 잠금 파일: 비공개 버킷 `clipboard-share-locked`(1일 수명), 파일별 삭제 키는 해시만 저장.
- 한도: 파일 5GB, 방 10GB, IP 하루 20GB.
## 알려진 정보 보관 지점 (열린 안건)
- 같은 네트워크·잠금 꺼짐 텍스트는 평문으로 서버 메모리 + 잠금 버킷 `_texts/<방>/<id>.json`에 남는다. 기간: 방에 기기가 있는 동안 최대 1일, 모두 나가면 10분 뒤 삭제(전체 공유는 10분, 1:1·그룹 방은 암호문 1일). 만료분은 60초 정리 때 R2 사본도 지운다(12-14 코드 확인, 실패하면 버킷 1일 규칙).
- 로그에는 파일 이름과 온전한 방 ID를 남기지 않는다. `backend/src/utils/logRedact.ts`를 쓰고 `logRedact.test.ts`가 막는다.
- push 구독은 잠금 버킷 `_push/`에 저장된다.
## 배운 것
(개선 루프가 근거와 함께 추가한다)
