# Intent: 베트남어 첫 화면(/vi/) 설명을 "붙여넣고 다른 기기에서 열기" 행동 중심으로 (레버 1', clipboard online 계열)

Author: growth-operator (agent, 10,000 전략 실행). Status: shipped. Created: 2026-12-20.
Trigger: ops/playbooks/growth-10k.md 3절 12-20(일) 레버 1'. 0058(/en/)·0063(/ru/) 패턴을 언어 홈에 하루 1개씩.

## Problem
- GSC 28일(11-21~12-18) /vi/: 노출 605 / 클릭 11 / CTR 1.8% / 평균 6.7위. 7일(12-12~12-18): 215 / 2 / 0.9% / 6.6위. 국가는 베트남 383.
- 검색어: "clipboard" 210 노출·1.4%·9.4위, **"clipboard online" 118 노출·클릭 0·4.6위**, "copy online" 12·0%·9.2위. 5위 안인데 클릭이 0이다.
- 지금 설명은 "Clipboard online miễn phí, không cần đăng ký hay cài app. Chuyển file, ảnh, văn bản từ điện thoại sang máy tính..."로 조건 나열 뒤 파일 전송 이야기다. "clipboard online"·"copy online"으로 찾는 사람의 행동(붙여넣고 다른 기기에서 꺼내 복사)이 앞에 없다.

## Change (사이트 전체 영향 1건, 자동 머지 허용 경로)
`frontend/src/i18n/locales/vi.json` seo.description 한 키만:
- 전: "Clipboard online miễn phí, không cần đăng ký hay cài app. Chuyển file, ảnh, văn bản từ điện thoại sang máy tính qua cùng Wi-Fi. Tự xóa khi rời đi."
- 후: "Clipboard online: dán văn bản, ảnh chụp màn hình hoặc tệp rồi mở và copy trên thiết bị khác. Miễn phí, không cần đăng ký hay cài app, cùng Wi-Fi tự kết nối."
- 길이: 160자 제한(src/seo/hreflang.test.js)에 맞춰 156자. 첫 시도 170자가 프론트 테스트에서 막혀 "không cần mã"를 뺐다.
- 제목(seo.title)과 landing.intro는 그대로(0001 교훈). "copy"는 베트남어 사용자가 그대로 쓰는 말이고 검색어 "copy online"과 맞춘 것.
- 보관 문장("Tự xóa khi rời đi")은 뺐다. owner #210(12-17) 보관 규칙이 범위별이라 한 줄 요약이 부정확해질 수 있어서(0063과 같은 이유).
- 사실 근거: llms.txt Quick facts(가입·설치 없음, 같은 Wi-Fi 자동 연결, 다른 기기에서 같은 페이지로 열기).

## Measure (배포일부터, GSC 2~3일 지연)
- 기준값: 위 28일·7일 값.
- 3일 확인 12-23: /vi/ 날짜별 평균 순위가 6.7위보다 3위 이상 나쁜 날이 3일 연속이면 원복.
- 7일 판독 12-27: /vi/ CTR, "clipboard online"·"clipboard" CTR, 클릭/일.
- 14일 판독 01-03: 성공 = /vi/ 7일 클릭이 적용 전 7일(2)의 3배 이상이고 순위 유지. 실패면 rejected(문구는 사실이라 원복하지 않음).
- 판독일 전에는 vi.json seo·landing.intro를 다시 건드리지 않는다.

## Result
- 2026-12-20: 배포(1afadd0 첫 시도 170자 → 프론트 테스트 hreflang.test.js 160자 제한에 막힘 → 698e960 156자로 고쳐 자동 머지). 라이브 /vi/ 200, meta description 새 문구 확인. 3일 12-23, 7일 12-27, 14일 01-03.
- 2026-12-23 3일 확인: /vi/ 날짜별 평균 순위 12-20 5.0(노출 9)·12-21 6.9(노출 13), GSC는 12-21까지. 기준 6.7보다 3위 이상 나쁜 날 없음 → 유지. 7일 12-27.
- 2026-12-27 7일 판독(GSC 도메인 속성, /vi/ 정확 일치): 적용 전 12-13~19 2클릭/179노출/CTR 1.1%/6.2위 → 후 12-20~26 7클릭/162노출/4.3%/5.9위. 날짜별 클릭 0·0·2·1·0·2·2, 순위 5.0~9.9(12-23만 9.9). 검색어 표: "clipboard online" 38노출 0클릭 4.2위 → 16노출 0클릭 4.8위, "clipboard" 59노출 0클릭 9.5위 → 31노출 0클릭 8.9위, "copy online" 2 → 2노출 0클릭. 늘어난 클릭은 "clipboardapp"(2), "clipboard web"(1)과 표에 안 나오는 검색어. 노리던 "clipboard online" 클릭은 아직 0이라 설명 문구 효과는 판단 보류, 페이지 클릭은 3.5배라 유지. 14일 01-03: 성공선(7일 클릭 6 이상, 순위 유지)은 7일 시점에 이미 넘었으니 01-03에는 "clipboard online" 클릭 1 이상이 나오는지도 함께 본다.
