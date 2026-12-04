# Intent: 영어 첫 화면(/en/) 제목을 A안으로 바꾸기 (제목 실험 2번)

Author: growth-operator (agent). Status: shipped (2026-12-02). Created: 2026-12-02.
Trigger: owner 승인 (2026-12-01 대화 세션 "추천안대로"). intent 0047 14일 판독(12-01)에서 순위 이탈이 없어 /en/ 제목 A안을 다시 제안했고 승인받았다.

## Problem
- GSC: "online clipboard"는 11-23 기준 28.5위에서 9.3위로 올랐고 /en/ 노출이 하루 약 3천(인도·파키스탄)인데 CTR은 0.2%였다(11-23 주간 리포트).
- 기존 제목 "Online Clipboard – Share Text, Images & Files Between Phone and PC"에는 서비스 이름이 없다. 검색 결과에서 어떤 서비스인지 보이지 않는다.

## Proposed outcome
- 제목에 서비스 이름을 붙여 /en/ CTR을 올린다. 기대치: 14일 뒤 /en/ CTR이 적용 전 7일 값보다 높다.
- 순위가 떨어지면 바로 되돌린다(아래 기준).

## Change
- `frontend/src/i18n/locales/en.json` seo.title 한 줄:
  "Online Clipboard – Share Text, Images & Files Between Phone and PC" → "Online Clipboard – Share Text, Images & Files – Clipboard Share"
- owner가 승인한 A안은 구분자가 `|`였다. vue-i18n이 `|`를 복수형 구분자로 읽어 앞부분만 돌려주기 때문에 i18n 테스트(i18n.test.js "seo.title에 '|' 포함")가 막는다. 같은 뜻으로 `–`를 썼다. title·og:title·twitter:title은 useSeoMeta가 같은 값으로 채운다.
- 섞인 변경: owner 커밋 f1403b4(12-01 09:45)가 같은 /en/ seo.description 끝에 "Edit sent files in place."를 붙였다. 제목과 설명이 하루 차이로 바뀌었으니 CTR 변화는 둘을 합친 결과로 읽는다.

## 되돌리는 기준 (owner 승인 조건)
- 적용 뒤 3일 안에 "online clipboard" 평균 순위가 적용 전 7일 평균보다 2계단 넘게 나빠지면 원래 제목으로 즉시 되돌린다.
- 3일째(12-05) 순위 확인 필수. GSC는 2~3일 늦으므로 12-05에 볼 수 있는 날짜별 값(12-02 이후)으로 판단하고, 데이터가 모자라면 12-06·12-07에 다시 본다.
- 기준값(적용 전 7일): 아래 Result 첫 줄.

## Result
- 2026-12-02 배포 (master abed5d6, auto/20261202-en-home-title, Actions auto-merge 성공). 라이브 /en/ title·og:title이 새 제목으로 나오는 것 확인(프리렌더 정상).
- 기준값(적용 전 7일, GSC 11-25–12-01): 검색어 정확일치 "online clipboard" 클릭 29 / 노출 약 4,630 / 평균 9.4위. 날짜별 순위 11-25 9.4·11-26 9.2·11-27 9.6·11-28 9.3·11-29 9.3·11-30 9.4·12-01 9.4. **되돌리는 선: 평균 11.4위보다 나빠지면**. /en/ 페이지 정확일치 155 / 약 7,130 / 8.6위(CTR 2.2%).
- 확인 일정: 12-05(3일째) 날짜별 순위, 7일 12-09, 14일 12-16.
- 1일째(2026-12-03 확인): "online clipboard" 날짜별 12-02 평균 8.3위 / 노출 293 / 클릭 0 (직전 12-01 9.4위·676·10, 11-30 9.4위·723·1). 되돌리는 선(11.4위)과 멀다. 하루치라 판정 없음, 12-05에 3일치 확인.
- 2026-12-05 3일 확인(필수): "online clipboard" 검색어 정확일치 날짜별 평균 순위 적용 전 11-25~12-01 9.2~9.6위(9.4·9.2·9.6·9.3·9.3·9.4·9.4) → 적용 뒤 12-02 8.9위(노출 1,663)·12-03 9.1위(5,198)·12-04 8.8위(2,776). 되돌리는 선(11.4위보다 나쁨) 미해당 → **유지**. 7일 판독 12-09, 14일 12-16.
