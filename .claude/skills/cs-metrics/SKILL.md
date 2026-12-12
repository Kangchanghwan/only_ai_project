---
name: cs-metrics
description: Clipboard Share 지표 확정 지식. GA4·Search Console 숫자를 읽고 해석할 때 쓴다.
---
# 지표 확정 지식
- 매일 루틴이 `ops/metrics/daily.csv`에 쌓는다(열 설명: `ops/playbooks/metrics.md`). 먼저 이 파일을 본다.
- GA4 속성 a215937843p519550737. 직접 봐야 하면 Aside MCP나 `scrape` 스킬로 대표 브라우저에서 연다. URL 형식은 metrics.md "빠른 수집 경로".
- 사용 패턴은 GA4 이벤트로만 본다. 서버 로그·R2 대시보드 수는 보관 정책 때문에 왜곡된다.
- `private_*`, `locked_*`는 1:1·그룹 방(항상 암호화)에서도 발생하므로 잠금 버튼 사용량이 아니다. 잠금 버튼은 `lock_toggle` 전까지 측정 불가.
- 바뀐 값은 "이전 → 이후"와 분모를 함께. 대표 본인·에이전트 테스트·vercel.com 리퍼럴·소수 사용자 급증은 "오염 의심".
- Search Console은 2~3일, 주간 판정은 7일 늦는다.
## 배운 것
(개선 루프가 근거와 함께 추가한다)
