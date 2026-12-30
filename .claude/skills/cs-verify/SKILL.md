---
name: cs-verify
description: Clipboard Share 실서버 검증 확정 지식. 배포 뒤 판정할 때 쓴다.
---
# 검증 확정 지식
- 브라우저: `frontend/node_modules/puppeteer` 또는 Aside MCP(대표 브라우저). 결과물은 `tmp/verify/<커밋해시>/`.
- 대상 `https://www.clipboardapp.org/?v=<커밋해시>`. 시크릿 컨텍스트 2개는 같은 네트워크 방에 들어간다.
- 화면: PC 1440x900, 모바일 390x844(isMobile, hasTouch).
- 판정은 DOM 값(data-testid). 주요 testid: my-identity, my-identity-trigger, device-list, device-row, other-count, reroll-button.
- 이 환경에서 못 하는 것: 실제 휴대폰 QR 스캔, 다른 네트워크 간 1:1, 학교망. 통과로 적지 않고 "대표 확인 필요"로 넘긴다.
- 체크리스트와 별도로 고정 시험(`cd frontend && npm run smoke`, 또는 Actions의 smoke 결과)이 통과했는지 확인한다. 실패나 미실행이면 전체 통과로 적지 않는다.
- 테스트 데이터는 반드시 지운다(실사용자 방에 남는다).
## 배운 것
(개선 루프가 근거와 함께 추가한다)
