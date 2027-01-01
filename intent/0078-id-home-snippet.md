# Intent: 인도네시아어 첫 화면(/id/) 설명을 "붙여넣고 다른 기기에서 열기" 행동 중심으로 (레버 1', clipboard 계열)

Author: growth-operator (agent, 10,000 전략 실행). Status: shipped. Created: 2027-01-01.
Trigger: ops/playbooks/growth-10k.md 7절 2주차 판정 4번. 0058(/en/, 14일 성공)·0063(/ru/)·0064(/vi/, 7일 CTR 1.1% → 4.3%) 패턴을 언어 홈 중 노출이 가장 큰 /id/에.

## Problem
- GSC 28일(12-03~12-31) /id/ 정확일치: 클릭 19 / 노출 2,171 / CTR 0.9% / 평균 8.8위. 7일(12-25~12-31): 8 / 1,207 / 0.7%. 국가는 인도네시아가 노출 대부분(1,967).
- 검색어: **"clipboard" 1,769 노출 · 4클릭 · 0.2% · 9.1위**, "clipboard online" 16 · 0 · 8위, "clip board"·"clipbord" 등 오타형 각 5~8노출 0클릭. 노출 대부분이 "clipboard" 한 단어다.
- 지금 설명은 "Clipboard online gratis, tanpa daftar dan aplikasi. Kirim file, foto, teks dari HP ke laptop ..."로 조건 나열 뒤 파일 전송 이야기이고, 끝의 "Terhapus saat keluar"(나가면 지워짐)는 owner #210(12-17) 뒤 범위별 보관 규칙과 맞지 않는 한 줄 요약이다.

## Change (사이트 전체 영향 1건, 자동 머지 허용 경로)
`frontend/src/i18n/locales/id.json` seo.description 한 키만:
- 전: "Clipboard online gratis, tanpa daftar dan aplikasi. Kirim file, foto, teks dari HP ke laptop lewat Wi-Fi sama, di browser. Terhapus saat keluar."
- 후: "Clipboard online: tempel teks, screenshot, atau file, lalu buka dan salin di perangkat lain. Gratis, tanpa daftar atau aplikasi. Wi-Fi sama terhubung otomatis." (159자, hreflang.test.js 160자 제한)
- 제목(seo.title)과 landing.intro는 그대로(0001 교훈). 버튼 이름은 id.json의 실제 값("Tempel" 붙여넣기, "Salin" 복사). "screenshot"은 길이 때문에 landing.intro의 "tangkapan layar" 대신 인도네시아어 사용자가 흔히 쓰는 말로.
- 보관 문장은 뺐다(0063·0064와 같은 이유).
- 사실 근거: llms.txt Quick facts(가입·설치 없음, 같은 Wi-Fi 자동 연결, 다른 기기에서 같은 페이지로 열기), id.json landing.intro.

## Measure (배포일부터, GSC 2~3일 지연)
- 기준값: 위 28일·7일 값.
- 3일 확인 01-04: /id/ 날짜별 평균 순위가 8.8위보다 3위 이상 나쁜 날이 3일 연속이면 원복.
- 7일 판독 01-08: /id/ CTR, "clipboard" CTR, 클릭/일.
- 14일 판독 01-15: 성공 = /id/ 7일 클릭이 적용 전 7일(8)의 2배 이상이고 순위 유지(10위 이내). 실패면 rejected(문구는 사실이라 원복하지 않음).
- 같은 기간 변수: 모든 언어 홈 프리렌더 본문의 한국어 두 단어('붙여넣기', '비밀번호로 잠그기')를 고치는 앱 코드 PR(01-01 연 것, owner 머지 시점). 머지일을 Result에 적어 전후를 나눠 본다.
- 판독일 전에는 id.json seo·landing.intro를 다시 건드리지 않는다.

## Result
- 2027-01-01: 배포(auto/20270101-id-home-snippet). 3일 01-04, 7일 01-08, 14일 01-15.
