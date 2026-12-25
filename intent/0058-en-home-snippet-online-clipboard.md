# Intent: 영어 첫 화면(/en/) 설명·첫 문단을 "붙여넣고 다른 기기에서 열기" 행동 중심으로 (레버 1, online clipboard CTR)

Author: growth-operator (agent, 10,000 전략 실행). Status: shipped. Created: 2026-12-17.
Trigger: owner 2026-12-17 10,000 목표 전략 레버 1. ops/playbooks/growth-10k.md.

## Problem
- GSC 검색어 정확일치 "online clipboard": 12-02~12-13 클릭 124 / 노출 57,589 / CTR 0.2% / 8.9위 (intent 0049 14일 판독). 같은 기간 /en/ 525 / 77,004 / 0.7% / 8.5위.
- 9위 안팎이면 보통 CTR이 이보다 높다. 노출의 대부분은 인도·파키스탄 등 영어권 밖이다(0049 Result).
- 지금 설명은 "Devices on the same Wi-Fi connect automatically ... Deleted when you leave. Edit sent files in place."로 기능 나열이다. 경쟁 상위 페이지(0001 조사)는 "코드/PIN 입력" 방식이라, 검색하는 사람은 "붙여넣고 다른 기기에서 꺼내기"를 찾는다고 보는 가설.

## Change (사이트 전체 영향 1건, 자동 머지 허용 경로)
`frontend/src/i18n/locales/en.json` 두 키만:
- seo.description → "Free online clipboard: paste text, screenshots or files, then open them on your other device. No sign-up, no app, no code to type on the same Wi-Fi." (148자, 앞의 행동 문장이 잘리지 않게)
- landing.intro(첫 화면 첫 문단) → 같은 행동 순서 + 다른 네트워크는 같은 방에 QR·링크로 들어온다는 사실 1문장.
- **제목(seo.title)은 그대로 둔다.** intent 0001에서 노출 대부분을 가진 검색어의 착지 제목을 통째로 바꿨다가 순위가 8위에서 20~30위로 밀렸다(0008 원복). 이번에는 제목 대신 설명·첫 문단만 바꿔 순위 위험을 줄인다.
- 사실 근거: 같은 와이파이 자동 연결(가입·코드 없음), 다른 네트워크는 방 초대 QR·링크·그림 코드(llms.txt Quick facts, 12-15 화면 확인).

## Measure (배포일부터, GSC 2~3일 지연)
- 기준값: 위 Problem의 12-02~12-13 값. 배포 직전 7일 값은 12-21 확인 때 같이 적는다.
- 3일 확인 12-21: 날짜별 "online clipboard" 평균 순위가 11.0위보다 나쁜 날이 3일 연속이면 즉시 원복(auto/YYYYMMDD-revert).
- 7일 판독 12-25: "online clipboard" CTR, /en/ CTR, /en/ 클릭/일.
- 14일 판독 12-31: 성공 = /en/ 클릭/일이 적용 전 14일보다 30% 이상 많고 순위 유지(9.5위 이내). 실패면 rejected, 문구는 사실이라 원복하지 않는다.
- 판독일 전에는 en.json seo·landing.intro를 다시 건드리지 않는다.

## Result
- 2026-12-21 3일 확인(GSC 마지막 날 12-18): /en/ 날짜별 순위 12-16 8.7 · 12-17 7.8 · 12-18 5.7(90클릭/15,057노출), "online clipboard" 12-16 9.2 · 12-17 7.9 · 12-18 5.5. 원복선(11.0위보다 나쁜 날 3일 연속)과 멀어 유지. 배포 직전 7일 기준값은 GSC 12-12~12-18 /en/ 377클릭/58,587노출/7.6위, "online clipboard" 80/42,425/0.2%/7.8위(배포일이 섞여 있어 7일 판독 때 12-10~16 값으로 다시 뽑는다). 7일 판독 12-25.
- 2026-12-25 7일 판독(하위 에이전트, GSC 12-17~12-23 7일 전부): /en/ 564클릭/91,797노출/CTR 0.61%/6.6위 vs 배포 전 7일 12-10~12-16 352/47,405/0.74%/8.6위 → 클릭/일 50.3 → 80.6(+60%). "online clipboard" 107/63,575/0.17%/6.4위 vs 72/34,845/0.21%/9.0위. 일별 최저 순위 /en/ 7.8·online clipboard 7.9(12-17)로 원복선(11.0위보다 나쁜 날 3일 연속) 해당 없음 → **유지**. 클릭 증가는 순위 상승과 노출 약 1.9배에 따른 것이고 CTR은 내려, 새 설명 문구가 CTR을 올렸다는 근거는 아직 없다. 14일 기준선: 12-03~12-16 /en/ 673클릭(하루 48.1). 최종 판정 12-31.
